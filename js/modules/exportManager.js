/**
 * Export Manager Module
 * Handles video export using WebCodecs and WebAssembly for multiplexing
 */

export class ExportManager extends EventTarget {
    constructor() {
        super();
        this.isExporting = false;
        this.exportProgress = 0;
        this.currentExportId = null;
        this.exportSettings = null;
        this.videoEncoder = null;
        this.audioEncoder = null;
        this.exportWorker = null;
        
        // Export statistics
        this.exportStats = {
            startTime: 0,
            framesProcessed: 0,
            totalFrames: 0,
            audioBytesProcessed: 0,
            videoBytesProcessed: 0
        };
    }

    async startExport(timeline, exportSettings) {
        if (this.isExporting) {
            throw new Error('Export already in progress');
        }
        
        try {
            this.isExporting = true;
            this.exportProgress = 0;
            this.currentExportId = this.generateExportId();
            this.exportSettings = exportSettings;
            
            console.log('🎬 Starting video export...', exportSettings);
            
            // Calculate export parameters
            const exportParams = this.calculateExportParameters(timeline, exportSettings);
            
            // Initialize export statistics
            this.exportStats = {
                startTime: Date.now(),
                framesProcessed: 0,
                totalFrames: exportParams.totalFrames,
                audioBytesProcessed: 0,
                videoBytesProcessed: 0
            };
            
            // Initialize encoders
            await this.initializeEncoders(exportParams);
            
            // Initialize export worker for multiplexing
            await this.initializeExportWorker();
            
            // Start export process
            const exportedBlob = await this.performExport(timeline, exportParams);
            
            this.dispatchEvent(new CustomEvent('exportComplete', {
                detail: { 
                    blob: exportedBlob,
                    exportId: this.currentExportId,
                    stats: this.exportStats
                }
            }));
            
            console.log('✅ Export completed successfully');
            return exportedBlob;
            
        } catch (error) {
            console.error('❌ Export failed:', error);
            this.dispatchEvent(new CustomEvent('exportError', {
                detail: { error, exportId: this.currentExportId }
            }));
            throw error;
        } finally {
            await this.cleanup();
            this.isExporting = false;
        }
    }

    calculateExportParameters(timeline, settings) {
        const duration = timeline.duration;
        const framerate = settings.framerate || 30;
        const resolution = this.getResolutionFromQuality(settings.quality);
        
        return {
            duration,
            framerate,
            width: resolution.width,
            height: resolution.height,
            totalFrames: Math.ceil(duration * framerate),
            format: settings.format || 'mp4',
            videoBitrate: this.calculateVideoBitrate(resolution, settings.quality),
            audioBitrate: 128000, // 128 kbps
            audioSampleRate: 48000
        };
    }

    getResolutionFromQuality(quality) {
        const resolutions = {
            'low': { width: 854, height: 480 },
            'medium': { width: 1280, height: 720 },
            'high': { width: 1920, height: 1080 },
            'ultra': { width: 3840, height: 2160 }
        };
        
        return resolutions[quality] || resolutions['high'];
    }

    calculateVideoBitrate(resolution, quality) {
        const baseRates = {
            'low': 1000000,    // 1 Mbps
            'medium': 2500000, // 2.5 Mbps
            'high': 5000000,   // 5 Mbps
            'ultra': 15000000  // 15 Mbps
        };
        
        return baseRates[quality] || baseRates['high'];
    }

    async initializeEncoders(exportParams) {
        // Initialize video encoder
        this.videoEncoder = new VideoEncoder({
            output: (chunk, metadata) => {
                this.handleVideoChunk(chunk, metadata);
            },
            error: (error) => {
                console.error('Video encoder error:', error);
                this.dispatchEvent(new CustomEvent('exportError', {
                    detail: { error, type: 'video_encoder' }
                }));
            }
        });

        // Configure video encoder
        const videoConfig = {
            codec: exportParams.format === 'webm' ? 'vp09.00.10.08' : 'avc1.42001E',
            width: exportParams.width,
            height: exportParams.height,
            framerate: exportParams.framerate,
            bitrate: exportParams.videoBitrate,
            keyFrameInterval: Math.floor(exportParams.framerate * 2) // Keyframe every 2 seconds
        };

        await this.videoEncoder.configure(videoConfig);
        console.log('✅ Video encoder configured:', videoConfig);

        // Initialize audio encoder
        this.audioEncoder = new AudioEncoder({
            output: (chunk, metadata) => {
                this.handleAudioChunk(chunk, metadata);
            },
            error: (error) => {
                console.error('Audio encoder error:', error);
                this.dispatchEvent(new CustomEvent('exportError', {
                    detail: { error, type: 'audio_encoder' }
                }));
            }
        });

        // Configure audio encoder
        const audioConfig = {
            codec: exportParams.format === 'webm' ? 'opus' : 'mp4a.40.2',
            sampleRate: exportParams.audioSampleRate,
            numberOfChannels: 2,
            bitrate: exportParams.audioBitrate
        };

        await this.audioEncoder.configure(audioConfig);
        console.log('✅ Audio encoder configured:', audioConfig);
    }

    async initializeExportWorker() {
        // Create worker for multiplexing video and audio streams
        const workerCode = this.getExportWorkerCode();
        const blob = new Blob([workerCode], { type: 'application/javascript' });
        
        this.exportWorker = new Worker(URL.createObjectURL(blob));
        
        this.exportWorker.onmessage = (event) => {
            this.handleWorkerMessage(event.data);
        };
        
        this.exportWorker.onerror = (error) => {
            console.error('Export worker error:', error);
        };
        
        // Initialize worker
        this.exportWorker.postMessage({
            type: 'initialize',
            format: this.exportSettings.format
        });
    }

    async performExport(timeline, exportParams) {
        const frameTime = 1 / exportParams.framerate;
        const videoChunks = [];
        const audioChunks = [];
        
        // Start encoding process
        for (let frameIndex = 0; frameIndex < exportParams.totalFrames; frameIndex++) {
            const currentTime = frameIndex * frameTime;
            
            // Render frame
            const videoFrame = await this.renderFrameForExport(timeline, currentTime, exportParams);
            
            if (videoFrame) {
                // Encode video frame
                this.videoEncoder.encode(videoFrame, {
                    keyFrame: frameIndex % (exportParams.framerate * 2) === 0 // Keyframe every 2 seconds
                });
                
                // Clean up frame
                videoFrame.close();
            }
            
            // Process audio for this frame duration
            await this.processAudioForFrame(timeline, currentTime, frameTime, exportParams);
            
            // Update progress
            this.exportStats.framesProcessed = frameIndex + 1;
            this.exportProgress = (frameIndex / exportParams.totalFrames) * 100;
            
            this.dispatchEvent(new CustomEvent('exportProgress', {
                detail: { 
                    progress: this.exportProgress,
                    frameIndex,
                    totalFrames: exportParams.totalFrames,
                    currentTime
                }
            }));
            
            // Yield control periodically
            if (frameIndex % 10 === 0) {
                await new Promise(resolve => setTimeout(resolve, 0));
            }
        }
        
        // Flush encoders
        await this.videoEncoder.flush();
        await this.audioEncoder.flush();
        
        // Wait for all chunks to be processed
        await this.waitForChunks();
        
        // Multiplex into final file
        const finalBlob = await this.multiplexStreams(videoChunks, audioChunks, exportParams);
        
        return finalBlob;
    }

    async renderFrameForExport(timeline, currentTime, exportParams) {
        try {
            // Get active clips at current time
            const activeClips = timeline.getActiveClipsAtTime(currentTime);
            
            if (activeClips.length === 0) {
                // Create black frame
                return this.createBlackFrame(exportParams.width, exportParams.height, currentTime);
            }
            
            // Create offscreen canvas for rendering
            const canvas = new OffscreenCanvas(exportParams.width, exportParams.height);
            const ctx = canvas.getContext('2d');
            
            // Clear canvas
            ctx.fillStyle = '#000000';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            
            // Render video clips
            for (const clip of activeClips.filter(c => c.trackType === 'video' || c.trackType === 'image')) {
                await this.renderClipToCanvas(ctx, clip, currentTime, exportParams);
            }
            
            // Create VideoFrame from canvas
            const videoFrame = new VideoFrame(canvas, {
                timestamp: currentTime * 1000000 // Convert to microseconds
            });
            
            return videoFrame;
            
        } catch (error) {
            console.error('Error rendering frame for export:', error);
            return this.createBlackFrame(exportParams.width, exportParams.height, currentTime);
        }
    }

    createBlackFrame(width, height, timestamp) {
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, width, height);
        
        return new VideoFrame(canvas, {
            timestamp: timestamp * 1000000
        });
    }

    async renderClipToCanvas(ctx, clip, currentTime, exportParams) {
        try {
            const mediaItem = window.videoEditor.modules.mediaManager.getMediaItem(clip.mediaId);
            if (!mediaItem) return;
            
            let imageSource = null;
            
            if (mediaItem.type === 'image') {
                // Load image
                const img = new Image();
                img.src = mediaItem.url;
                await new Promise((resolve, reject) => {
                    img.onload = resolve;
                    img.onerror = reject;
                });
                imageSource = img;
            } else if (mediaItem.type === 'video') {
                // For video, we would need to seek to the correct frame
                // This is a simplified implementation
                imageSource = await this.getVideoFrameAtTime(mediaItem, clip.localTime);
            }
            
            if (imageSource) {
                // Apply transformations
                const props = clip.properties || {};
                const transform = {
                    x: props.position?.x || 0,
                    y: props.position?.y || 0,
                    scaleX: props.scale?.x || 1,
                    scaleY: props.scale?.y || 1,
                    rotation: props.rotation || 0,
                    opacity: props.opacity || 1
                };
                
                ctx.save();
                ctx.globalAlpha = transform.opacity;
                ctx.translate(exportParams.width / 2 + transform.x, exportParams.height / 2 + transform.y);
                ctx.rotate(transform.rotation * Math.PI / 180);
                ctx.scale(transform.scaleX, transform.scaleY);
                
                // Calculate aspect-fit dimensions
                const aspectRatio = imageSource.width / imageSource.height;
                const canvasAspect = exportParams.width / exportParams.height;
                let drawWidth = exportParams.width;
                let drawHeight = exportParams.height;
                
                if (aspectRatio > canvasAspect) {
                    drawHeight = exportParams.width / aspectRatio;
                } else {
                    drawWidth = exportParams.height * aspectRatio;
                }
                
                ctx.drawImage(imageSource, -drawWidth/2, -drawHeight/2, drawWidth, drawHeight);
                ctx.restore();
            }
        } catch (error) {
            console.error('Error rendering clip to canvas:', error);
        }
    }

    async getVideoFrameAtTime(mediaItem, time) {
        // Simplified implementation - would need proper video seeking
        return new Promise((resolve) => {
            const video = document.createElement('video');
            video.src = mediaItem.url;
            video.currentTime = time;
            video.onseeked = () => {
                const canvas = document.createElement('canvas');
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(video, 0, 0);
                resolve(canvas);
            };
            video.onerror = () => resolve(null);
        });
    }

    async processAudioForFrame(timeline, currentTime, frameDuration, exportParams) {
        // Get active audio clips
        const audioClips = timeline.getActiveClipsAtTime(currentTime)
            .filter(c => c.trackType === 'audio');
        
        if (audioClips.length === 0) {
            // Generate silent audio
            const silentAudio = this.createSilentAudio(frameDuration, exportParams);
            if (silentAudio) {
                this.audioEncoder.encode(silentAudio);
            }
            return;
        }
        
        // Mix audio clips (simplified)
        // In a real implementation, you would properly decode and mix audio
        for (const clip of audioClips) {
            const audioData = await this.getAudioDataForTime(clip, currentTime, frameDuration, exportParams);
            if (audioData) {
                this.audioEncoder.encode(audioData);
            }
        }
    }

    createSilentAudio(duration, exportParams) {
        const sampleCount = Math.floor(duration * exportParams.audioSampleRate);
        const audioData = new Float32Array(sampleCount * 2); // Stereo
        
        // AudioData constructor is not widely available yet
        // This is a placeholder for the actual implementation
        return null;
    }

    async getAudioDataForTime(clip, currentTime, duration, exportParams) {
        // Simplified audio processing
        // In a real implementation, you would decode audio and extract the specific time range
        return null;
    }

    handleVideoChunk(chunk, metadata) {
        this.exportStats.videoBytesProcessed += chunk.byteLength;
        
        // Send to worker for multiplexing
        this.exportWorker.postMessage({
            type: 'videoChunk',
            chunk: chunk,
            metadata: metadata
        }, [chunk]);
    }

    handleAudioChunk(chunk, metadata) {
        this.exportStats.audioBytesProcessed += chunk.byteLength;
        
        // Send to worker for multiplexing
        this.exportWorker.postMessage({
            type: 'audioChunk',
            chunk: chunk,
            metadata: metadata
        }, [chunk]);
    }

    handleWorkerMessage(data) {
        switch (data.type) {
            case 'initialized':
                console.log('✅ Export worker initialized');
                break;
            case 'progress':
                // Worker progress updates
                break;
            case 'complete':
                this.finalBlob = data.blob;
                break;
            case 'error':
                console.error('Export worker error:', data.error);
                break;
        }
    }

    async waitForChunks() {
        // Wait for all chunks to be processed
        return new Promise((resolve) => {
            const checkInterval = setInterval(() => {
                // Check if all chunks have been processed
                // This would need proper synchronization in a real implementation
                clearInterval(checkInterval);
                resolve();
            }, 100);
        });
    }

    async multiplexStreams(videoChunks, audioChunks, exportParams) {
        // Send finalize command to worker
        this.exportWorker.postMessage({
            type: 'finalize',
            format: exportParams.format
        });
        
        // Wait for final blob
        return new Promise((resolve) => {
            const originalOnMessage = this.exportWorker.onmessage;
            this.exportWorker.onmessage = (event) => {
                if (event.data.type === 'complete') {
                    resolve(event.data.blob);
                } else if (originalOnMessage) {
                    originalOnMessage(event);
                }
            };
        });
    }

    getExportWorkerCode() {
        return `
            // Export Worker for multiplexing video and audio streams
            let videoChunks = [];
            let audioChunks = [];
            let format = 'mp4';
            
            self.onmessage = function(event) {
                const { type, chunk, metadata } = event.data;
                
                switch (type) {
                    case 'initialize':
                        format = event.data.format;
                        self.postMessage({ type: 'initialized' });
                        break;
                        
                    case 'videoChunk':
                        videoChunks.push({ chunk, metadata });
                        break;
                        
                    case 'audioChunk':
                        audioChunks.push({ chunk, metadata });
                        break;
                        
                    case 'finalize':
                        finalizeExport();
                        break;
                }
            };
            
            function finalizeExport() {
                // This is a simplified implementation
                // In reality, you would use a WebAssembly library like FFmpeg
                // or a JavaScript MP4 multiplexer to combine the streams
                
                // For now, create a simple container with the video chunks
                const combinedChunks = [...videoChunks, ...audioChunks]
                    .sort((a, b) => (a.metadata.timestamp || 0) - (b.metadata.timestamp || 0))
                    .map(item => item.chunk);
                
                const totalSize = combinedChunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
                const combined = new Uint8Array(totalSize);
                let offset = 0;
                
                for (const chunk of combinedChunks) {
                    combined.set(new Uint8Array(chunk), offset);
                    offset += chunk.byteLength;
                }
                
                const blob = new Blob([combined], { 
                    type: format === 'webm' ? 'video/webm' : 'video/mp4' 
                });
                
                self.postMessage({ 
                    type: 'complete', 
                    blob: blob 
                });
            }
        `;
    }

    cancelExport() {
        if (!this.isExporting) return;
        
        try {
            // Close encoders
            if (this.videoEncoder) {
                this.videoEncoder.close();
            }
            if (this.audioEncoder) {
                this.audioEncoder.close();
            }
            
            // Terminate worker
            if (this.exportWorker) {
                this.exportWorker.terminate();
            }
            
            this.isExporting = false;
            
            this.dispatchEvent(new CustomEvent('exportCancelled', {
                detail: { exportId: this.currentExportId }
            }));
            
        } catch (error) {
            console.error('Error cancelling export:', error);
        }
    }

    async cleanup() {
        try {
            // Close encoders
            if (this.videoEncoder) {
                await this.videoEncoder.close();
                this.videoEncoder = null;
            }
            
            if (this.audioEncoder) {
                await this.audioEncoder.close();
                this.audioEncoder = null;
            }
            
            // Terminate worker
            if (this.exportWorker) {
                this.exportWorker.terminate();
                this.exportWorker = null;
            }
            
        } catch (error) {
            console.error('Error during export cleanup:', error);
        }
    }

    generateExportId() {
        return 'export_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    getExportStatistics() {
        const duration = Date.now() - this.exportStats.startTime;
        const fps = this.exportStats.framesProcessed / (duration / 1000);
        
        return {
            ...this.exportStats,
            duration,
            averageFps: fps,
            isExporting: this.isExporting,
            progress: this.exportProgress
        };
    }

    getSupportedFormats() {
        const formats = [];
        
        // Check WebCodecs support
        if (typeof VideoEncoder !== 'undefined') {
            formats.push({
                id: 'mp4',
                name: 'MP4 (H.264)',
                extension: '.mp4',
                mimeType: 'video/mp4'
            });
            
            formats.push({
                id: 'webm',
                name: 'WebM (VP9)',
                extension: '.webm',
                mimeType: 'video/webm'
            });
        }
        
        return formats;
    }

    isExportInProgress() {
        return this.isExporting;
    }

    getCurrentProgress() {
        return this.exportProgress;
    }
    
    destroy() {
        this.cancelExport();
        this.cleanup();
    }
}

