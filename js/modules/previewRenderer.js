/**
 * Preview Renderer Module
 * Handles video playback and preview rendering using WebCodecs and WebGPU
 */

export class PreviewRenderer extends EventTarget {
    constructor(webgpuRenderer) {
        super();
        this.webgpuRenderer = webgpuRenderer;
        this.canvas = null;
        this.isPlaying = false;
        this.currentTime = 0;
        this.duration = 0;
        this.quality = 1.0;
        this.timeline = null;
        this.targetFPS = 30;
        this.lastRenderTimeMs = 0;
        
        // Playback state
        this.playbackStartTime = 0;
        this.performanceStartTime = 0;
        this.animationFrameId = null;
        
        // Video decoders for different clips
        this.videoDecoders = new Map();
        this.audioDecoders = new Map();
        this.videoElements = new Map();
        
        // Frame cache for performance
        this.frameCache = new Map();
        this.maxCacheSize = 100;
        
        // Audio context for playback
        this.audioContext = null;
        this.audioBuffers = new Map();
        this.activeAudioTrackIds = new Set();
        this.audioSyncIntervalId = null;
        
        this.initialize();
    }

    async initialize() {
        this.canvas = document.getElementById('preview-canvas');
        if (!this.canvas) {
            throw new Error('Preview canvas not found');
        }
        
        // Initialize audio context
        this.audioContext = new (window.AudioContext || window.webkitAudioContext)();
        
        // Set up resize observer
        this.setupResizeObserver();
        
        console.log('✅ Preview renderer initialized');
    }

    setupResizeObserver() {
        const resizeObserver = new ResizeObserver((entries) => {
            for (const entry of entries) {
                if (entry.target === this.canvas.parentElement) {
                    this.handleResize();
                }
            }
        });
        
        resizeObserver.observe(this.canvas.parentElement);
    }

    updateTimeline(timelineData) {
        this.timeline = timelineData;
        this.duration = timelineData.duration || 0;
        
        // Clear cache when timeline changes
        this.clearFrameCache();
        
        // Update duration display
        this.dispatchEvent(new CustomEvent('durationChanged', {
            detail: { duration: this.duration }
        }));
    }

    async play() {
        if (this.isPlaying) return;
        
        // Resume audio context if suspended
        if (this.audioContext.state === 'suspended') {
            await this.audioContext.resume();
        }
        
        this.isPlaying = true;
        this.playbackStartTime = this.currentTime;
        this.performanceStartTime = performance.now();
        this.syncAudioPlaybackNow();
        // Periodically re-sync audio with timeline in case of drift
        this.audioSyncIntervalId = setInterval(() => this.syncAudioPlaybackNow(), 300);
        
        this.startPlaybackLoop();
        
        this.dispatchEvent(new CustomEvent('playStateChanged', {
            detail: { isPlaying: true }
        }));
    }

    pause() {
        if (!this.isPlaying) return;
        
        this.isPlaying = false;
        
        if (this.animationFrameId) {
            cancelAnimationFrame(this.animationFrameId);
            this.animationFrameId = null;
        }
        if (this.audioSyncIntervalId) {
            clearInterval(this.audioSyncIntervalId);
            this.audioSyncIntervalId = null;
        }
        this.stopAllAudio();
        
        this.dispatchEvent(new CustomEvent('playStateChanged', {
            detail: { isPlaying: false }
        }));
    }

    stop() {
        this.pause();
        this.seekTo(0);
    }

    async seekTo(time) {
        this.currentTime = Math.max(0, Math.min(time, this.duration));
        
        // If playing, update playback timing
        if (this.isPlaying) {
            this.playbackStartTime = this.currentTime;
            this.performanceStartTime = performance.now();
        }
        // Re-sync audio on seek
        this.stopAllAudio();
        if (this.isPlaying) {
            this.syncAudioPlaybackNow();
        }
        
        // Render current frame
        await this.renderFrame();
        
        this.dispatchEvent(new CustomEvent('timeChanged', {
            detail: { time: this.currentTime }
        }));
    }

    setQuality(qualityLevel) {
        this.quality = Math.max(0.25, Math.min(1.0, qualityLevel));
        this.handleResize();
    }

    startPlaybackLoop() {
        const loop = async () => {
            if (!this.isPlaying) return;
            
            // Calculate current time based on performance timing
            const elapsed = (performance.now() - this.performanceStartTime) / 1000;
            this.currentTime = this.playbackStartTime + elapsed;
            
            // Check if we've reached the end
            if (this.currentTime >= this.duration) {
                this.currentTime = this.duration;
                this.pause();
                return;
            }
            
            // Render at target FPS to reduce jank
            const nowMs = performance.now();
            const minFrameInterval = 1000 / this.targetFPS;
            if (nowMs - this.lastRenderTimeMs >= minFrameInterval) {
                this.lastRenderTimeMs = nowMs;
                await this.renderFrame();
            }
            
            // Dispatch time update
            this.dispatchEvent(new CustomEvent('frameRendered', {
                detail: { currentTime: this.currentTime }
            }));
            
            this.animationFrameId = requestAnimationFrame(loop);
        };
        
        this.animationFrameId = requestAnimationFrame(loop);
    }

    async renderFrame() {
        if (!this.timeline || !this.webgpuRenderer.isInitialized) {
            return;
        }
        
        try {
            // Get active clips at current time
            const activeClips = this.timeline.getActiveClipsAtTime(this.currentTime);
            
            if (activeClips.length === 0) {
                // Clear canvas if no active clips
                this.webgpuRenderer.clear();
                return;
            }
            
            const layers = [];
            
            // Process video clips
            for (const clip of activeClips.filter(c => c.trackType === 'video' || c.trackType === 'image')) {
                const frame = await this.getFrameForClip(clip);
                if (frame) {
                    layers.push({
                        videoFrame: frame,
                        transformations: this.getClipTransformations(clip),
                        effects: this.getClipEffects(clip),
                        opacity: clip.properties.opacity || 1
                    });
                }
            }
            
            // Render layers
            if (layers.length > 0) {
                await this.webgpuRenderer.renderMultipleLayers(layers);
            } else {
                this.webgpuRenderer.clear();
            }
            
            // Process audio clips
            await this.processAudioClips(activeClips.filter(c => c.trackType === 'audio'));
            
        } catch (error) {
            console.error('Error rendering frame:', error);
        }
    }

    async getFrameForClip(clip) {
        const cacheKey = `${clip.id}_${clip.localTime.toFixed(2)}`;
        
        // Check frame cache first
        if (this.frameCache.has(cacheKey)) {
            return this.frameCache.get(cacheKey);
        }
        
        const mediaItem = window.videoEditor.modules.mediaManager.getMediaItem(clip.mediaId);
        if (!mediaItem) return null;
        
        let frame = null;
        
        if (mediaItem.type === 'video') {
            frame = await this.getVideoFrame(mediaItem, clip.localTime + clip.trimStart);
        } else if (mediaItem.type === 'image') {
            frame = await this.getImageFrame(mediaItem);
        }
        
        // Cache the frame
        if (frame) {
            this.cacheFrame(cacheKey, frame);
        }
        
        return frame;
    }

    async getVideoFrame(mediaItem, timestamp) {
        // Use HTMLVideoElement as an external texture source for smoother playback
        const videoEl = await this.getOrCreateVideoElement(mediaItem);
        this.ensureVideoSynced(videoEl, timestamp);
        return videoEl;
    }

    async getOrCreateVideoElement(mediaItem) {
        let videoEl = this.videoElements.get(mediaItem.id);
        if (!videoEl) {
            videoEl = document.createElement('video');
            videoEl.src = mediaItem.url;
            videoEl.muted = true; // Prevent double-audio; audio handled by Web Audio
            videoEl.playsInline = true;
            videoEl.preload = 'auto';
            videoEl.crossOrigin = 'anonymous';
            this.videoElements.set(mediaItem.id, videoEl);
        }
        return videoEl;
    }

    ensureVideoSynced(videoEl, targetTime) {
        // Keep video element roughly in sync with requested timestamp
        const drift = Math.abs((videoEl.currentTime || 0) - targetTime);
        if (Number.isFinite(targetTime) && (isNaN(videoEl.currentTime) || drift > 0.1)) {
            try {
                videoEl.currentTime = Math.max(0, targetTime);
            } catch (e) {
                // Some browsers may throw during rapid seeks; ignore
            }
        }
        if (this.isPlaying && videoEl.paused && videoEl.readyState >= 2) {
            videoEl.play().catch(() => {});
        } else if (!this.isPlaying && !videoEl.paused) {
            videoEl.pause();
        }
    }

    async createVideoDecoder(mediaItem) {
        try {
            // This would normally involve parsing the video file
            // and configuring the decoder with proper codec parameters
            const decoder = new VideoDecoder({
                output: (frame) => {
                    // Handle decoded frame
                },
                error: (error) => {
                    console.error('Video decoder error:', error);
                }
            });
            
            // Configure decoder (simplified)
            decoder.configure({
                codec: 'avc1.42001E', // H.264 baseline
                // Additional configuration would come from parsing the video file
            });
            
            return decoder;
        } catch (error) {
            console.error('Failed to create video decoder:', error);
            return null;
        }
    }

    async getImageFrame(mediaItem) {
        // For images, we need to convert to a VideoFrame
        try {
            const img = new Image();
            img.src = mediaItem.url;
            
            await new Promise((resolve, reject) => {
                img.onload = resolve;
                img.onerror = reject;
            });
            
            // Create a video frame from the image
            const canvas = document.createElement('canvas');
            canvas.width = img.naturalWidth;
            canvas.height = img.naturalHeight;
            
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0);
            
            // Convert canvas to VideoFrame
            const videoFrame = new VideoFrame(canvas, {
                timestamp: 0
            });
            
            return videoFrame;
            
        } catch (error) {
            console.error('Failed to create image frame:', error);
            return null;
        }
    }

    createPlaceholderVideoFrame(mediaItem) {
        // Create a placeholder video frame for testing
        try {
            const canvas = document.createElement('canvas');
            canvas.width = mediaItem.metadata.width || 1920;
            canvas.height = mediaItem.metadata.height || 1080;
            
            const ctx = canvas.getContext('2d');
            
            // Create a gradient background
            const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
            gradient.addColorStop(0, '#2196F3');
            gradient.addColorStop(1, '#1976D2');
            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            
            // Add some text
            ctx.fillStyle = 'white';
            ctx.font = '48px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(mediaItem.name, canvas.width / 2, canvas.height / 2);
            
            // Add timestamp
            ctx.font = '24px Arial';
            ctx.fillText(`Time: ${this.currentTime.toFixed(2)}s`, canvas.width / 2, canvas.height / 2 + 60);
            
            const videoFrame = new VideoFrame(canvas, {
                timestamp: this.currentTime * 1000000 // Convert to microseconds
            });
            
            return videoFrame;
            
        } catch (error) {
            console.error('Failed to create placeholder video frame:', error);
            return null;
        }
    }

    getClipTransformations(clip) {
        const props = clip.properties || {};
        return {
            positionX: (props.position?.x || 0) / this.canvas.width * 2, // Convert to normalized coordinates
            positionY: (props.position?.y || 0) / this.canvas.height * 2,
            scaleX: props.scale?.x || 1,
            scaleY: props.scale?.y || 1,
            rotation: (props.rotation || 0) * Math.PI / 180 // Convert to radians
        };
    }

    getClipEffects(clip) {
        const props = clip.properties || {};
        const effects = props.effects || [];
        
        // Extract effect parameters
        const effectParams = {
            brightness: 0,
            contrast: 0,
            saturation: 0,
            hue: 0,
            opacity: props.opacity || 1,
            blur: 0
        };
        
        // Apply effects from the effects array
        effects.forEach(effect => {
            switch (effect.type) {
                case 'brightness':
                    effectParams.brightness = effect.value || 0;
                    break;
                case 'contrast':
                    effectParams.contrast = effect.value || 0;
                    break;
                case 'saturation':
                    effectParams.saturation = effect.value || 0;
                    break;
                case 'hue':
                    effectParams.hue = effect.value || 0;
                    break;
                case 'blur':
                    effectParams.blur = effect.value || 0;
                    break;
            }
        });
        
        return effectParams;
    }

    async processAudioClips(audioClips) {
        // Process audio playback for active audio clips
        // This is a simplified implementation
        // Handled by syncAudioPlaybackNow()
    }

    syncAudioPlaybackNow() {
        try {
            const audioProcessor = window.videoEditor?.modules?.audioProcessor;
            if (!audioProcessor) return;
            if (!this.timeline) return;
            
            const activeAudioClips = this.timeline
                .getActiveClipsAtTime(this.currentTime)
                .filter(c => c.trackType === 'audio');

            const nextActiveIds = new Set(activeAudioClips.map(c => c.id));

            // Stop tracks that are no longer active
            for (const playingId of Array.from(this.activeAudioTrackIds)) {
                if (!nextActiveIds.has(playingId)) {
                    audioProcessor.stopTrack(playingId);
                    this.activeAudioTrackIds.delete(playingId);
                }
            }

            // Start or update active tracks
            for (const clip of activeAudioClips) {
                const mediaItem = window.videoEditor.modules.mediaManager.getMediaItem(clip.mediaId);
                if (!mediaItem || !mediaItem.file) continue; // Skip if file is unavailable (e.g., demo content)

                // Create track if needed
                if (!audioProcessor.tracks.has(clip.id)) {
                    audioProcessor.createAudioTrack(clip.id, mediaItem).then(() => {
                        this.startOrUpdateAudioClip(audioProcessor, clip);
                    }).catch(() => {});
                } else {
                    this.startOrUpdateAudioClip(audioProcessor, clip);
                }
            }
        } catch (err) {
            // Prevent preview loop from crashing due to audio errors
            console.warn('Audio sync warning:', err);
        }
    }

    startOrUpdateAudioClip(audioProcessor, clip) {
        const mediaOffset = Math.max(0, (this.currentTime - clip.startTime) + (clip.trimStart || 0));
        // If not playing, start it
        const track = audioProcessor.tracks.get(clip.id);
        if (!track || !track.isPlaying) {
            audioProcessor.playTrack(clip.id, audioProcessor.getCurrentTime() + 0.01, mediaOffset);
            // Apply volume/pan if provided
            if (clip.properties?.volume !== undefined) {
                audioProcessor.setTrackVolume(clip.id, clip.properties.volume);
            }
            if (clip.properties?.pan !== undefined) {
                audioProcessor.setTrackPan(clip.id, clip.properties.pan);
            }
            this.activeAudioTrackIds.add(clip.id);
        }
    }

    stopAllAudio() {
        try {
            const audioProcessor = window.videoEditor?.modules?.audioProcessor;
            if (!audioProcessor) return;
            for (const id of Array.from(this.activeAudioTrackIds)) {
                audioProcessor.stopTrack(id);
            }
            this.activeAudioTrackIds.clear();
        } catch (e) {
            // ignore
        }
    }

    cacheFrame(key, frame) {
        // Simple LRU cache implementation
        if (this.frameCache.size >= this.maxCacheSize) {
            const firstKey = this.frameCache.keys().next().value;
            const oldFrame = this.frameCache.get(firstKey);
            if (oldFrame && typeof oldFrame.close === 'function') {
                oldFrame.close();
            }
            this.frameCache.delete(firstKey);
        }
        
        this.frameCache.set(key, frame);
    }

    clearFrameCache() {
        // Clean up all cached frames
        for (const frame of this.frameCache.values()) {
            if (frame && typeof frame.close === 'function') {
                frame.close();
            }
        }
        this.frameCache.clear();
    }

    handleResize() {
        if (!this.canvas) return;
        
        const container = this.canvas.parentElement;
        const containerRect = container.getBoundingClientRect();
        
        // Calculate canvas size based on container and quality
        const maxWidth = containerRect.width - 40; // Some padding
        const maxHeight = containerRect.height - 40;
        
        // Maintain 16:9 aspect ratio
        const aspectRatio = 16 / 9;
        let canvasWidth, canvasHeight;
        
        if (maxWidth / maxHeight > aspectRatio) {
            canvasHeight = maxHeight;
            canvasWidth = canvasHeight * aspectRatio;
        } else {
            canvasWidth = maxWidth;
            canvasHeight = canvasWidth / aspectRatio;
        }
        
        // Apply quality scaling
        canvasWidth *= this.quality;
        canvasHeight *= this.quality;
        
        this.canvas.width = canvasWidth;
        this.canvas.height = canvasHeight;
        this.canvas.style.width = (canvasWidth / this.quality) + 'px';
        this.canvas.style.height = (canvasHeight / this.quality) + 'px';
        
        // Update WebGPU renderer
        if (this.webgpuRenderer) {
            this.webgpuRenderer.resize(canvasWidth, canvasHeight);
        }
        
        // Re-render current frame
        this.renderFrame();
    }

    clear() {
        this.pause();
        this.currentTime = 0;
        this.duration = 0;
        this.timeline = null;
        
        // Clear caches
        this.clearFrameCache();
        
        // Clear decoders
        for (const decoder of this.videoDecoders.values()) {
            try {
                decoder.close();
            } catch (error) {
                // Ignore cleanup errors
            }
        }
        this.videoDecoders.clear();
        
        for (const decoder of this.audioDecoders.values()) {
            try {
                decoder.close();
            } catch (error) {
                // Ignore cleanup errors
            }
        }
        this.audioDecoders.clear();
        
        // Clear canvas
        if (this.webgpuRenderer) {
            this.webgpuRenderer.clear();
        }
    }

    getCurrentTime() {
        return this.currentTime;
    }

    getDuration() {
        return this.duration;
    }

    isCurrentlyPlaying() {
        return this.isPlaying;
    }

    // Export current frame as image
    async captureFrame() {
        if (!this.canvas) return null;
        
        try {
            const blob = await new Promise(resolve => {
                this.canvas.toBlob(resolve, 'image/png');
            });
            return blob;
        } catch (error) {
            console.error('Failed to capture frame:', error);
            return null;
        }
    }

    destroy() {
        this.clear();
        
        // Clean up audio context
        if (this.audioContext) {
            this.audioContext.close();
        }
    }
}
