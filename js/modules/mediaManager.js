/**
 * Media Manager Module
 * Handles media import, storage, metadata extraction, and thumbnail generation
 */

export class MediaManager extends EventTarget {
    constructor() {
        super();
        this.mediaItems = new Map();
        this.thumbnailCache = new Map();
        this.workers = new Map();
        this.dbName = 'CapCutClone';
        this.dbVersion = 1;
        this.db = null;
        
        this.initializeDatabase();
        this.initializeWorkers();
    }

    async initializeDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);
            
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                this.db = request.result;
                resolve();
            };
            
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                
                // Media metadata store
                if (!db.objectStoreNames.contains('media')) {
                    const mediaStore = db.createObjectStore('media', { keyPath: 'id' });
                    mediaStore.createIndex('type', 'type');
                    mediaStore.createIndex('name', 'name');
                }
                
                // Thumbnail store
                if (!db.objectStoreNames.contains('thumbnails')) {
                    db.createObjectStore('thumbnails', { keyPath: 'mediaId' });
                }
                
                // Project media references
                if (!db.objectStoreNames.contains('projectMedia')) {
                    const projectMediaStore = db.createObjectStore('projectMedia', { keyPath: 'id' });
                    projectMediaStore.createIndex('projectId', 'projectId');
                }
            };
        });
    }

    initializeWorkers() {
        // Create workers for thumbnail generation
        this.workers.thumbnail = new Worker(
            URL.createObjectURL(new Blob([this.getThumbnailWorkerCode()], { type: 'application/javascript' }))
        );
        
        this.workers.thumbnail.onmessage = (event) => {
            this.handleThumbnailWorkerMessage(event.data);
        };

        // Create worker for metadata extraction
        this.workers.metadata = new Worker(
            URL.createObjectURL(new Blob([this.getMetadataWorkerCode()], { type: 'application/javascript' }))
        );
        
        this.workers.metadata.onmessage = (event) => {
            this.handleMetadataWorkerMessage(event.data);
        };
    }

    async addMedia(file) {
        try {
            const mediaId = this.generateId();
            const mediaType = this.getMediaType(file.type);
            
            // Create media item
            const mediaItem = {
                id: mediaId,
                name: file.name,
                type: mediaType,
                mimeType: file.type,
                size: file.size,
                file: file,
                url: URL.createObjectURL(file),
                metadata: {},
                thumbnail: null,
                dateAdded: Date.now(),
                status: 'processing'
            };
            
            this.mediaItems.set(mediaId, mediaItem);
            
            // Update UI immediately
            this.updateMediaLibraryUI();
            
            // Extract metadata in background
            await this.extractMetadata(mediaItem);
            
            // Generate thumbnail in background
            await this.generateThumbnail(mediaItem);
            
            // Save to IndexedDB
            await this.saveToDatabase(mediaItem);
            
            mediaItem.status = 'ready';
            this.updateMediaLibraryUI();
            
            this.dispatchEvent(new CustomEvent('mediaAdded', { 
                detail: { mediaItem } 
            }));
            
            return mediaItem;
            
        } catch (error) {
            console.error('Failed to add media:', error);
            throw error;
        }
    }

    getMediaType(mimeType) {
        if (mimeType.startsWith('video/')) return 'video';
        if (mimeType.startsWith('audio/')) return 'audio';
        if (mimeType.startsWith('image/')) return 'image';
        return 'unknown';
    }

    async extractMetadata(mediaItem) {
        return new Promise((resolve, reject) => {
            const requestId = this.generateId();
            
            const timeout = setTimeout(() => {
                reject(new Error('Metadata extraction timeout'));
            }, 30000);
            
            const messageHandler = (event) => {
                if (event.data.requestId === requestId) {
                    clearTimeout(timeout);
                    this.workers.metadata.removeEventListener('message', messageHandler);
                    
                    if (event.data.error) {
                        reject(new Error(event.data.error));
                    } else {
                        mediaItem.metadata = event.data.metadata;
                        resolve(event.data.metadata);
                    }
                }
            };
            
            this.workers.metadata.addEventListener('message', messageHandler);
            
            // Send file to worker for processing
            this.workers.metadata.postMessage({
                requestId,
                file: mediaItem.file,
                type: mediaItem.type
            });
        });
    }

    async generateThumbnail(mediaItem) {
        return new Promise((resolve, reject) => {
            const requestId = this.generateId();
            
            const timeout = setTimeout(() => {
                reject(new Error('Thumbnail generation timeout'));
            }, 15000);
            
            const messageHandler = (event) => {
                if (event.data.requestId === requestId) {
                    clearTimeout(timeout);
                    this.workers.thumbnail.removeEventListener('message', messageHandler);
                    
                    if (event.data.error) {
                        reject(new Error(event.data.error));
                    } else {
                        mediaItem.thumbnail = event.data.thumbnail;
                        this.thumbnailCache.set(mediaItem.id, event.data.thumbnail);
                        resolve(event.data.thumbnail);
                    }
                }
            };
            
            this.workers.thumbnail.addEventListener('message', messageHandler);
            
            this.workers.thumbnail.postMessage({
                requestId,
                file: mediaItem.file,
                type: mediaItem.type,
                url: mediaItem.url
            });
        });
    }

    async saveToDatabase(mediaItem) {
        if (!this.db) return;
        
        const transaction = this.db.transaction(['media', 'thumbnails'], 'readwrite');
        
        // Save media metadata (without the File object)
        const mediaData = {
            ...mediaItem,
            file: null, // Don't store the actual file
            url: null   // Don't store the blob URL
        };
        
        transaction.objectStore('media').put(mediaData);
        
        // Save thumbnail separately
        if (mediaItem.thumbnail) {
            transaction.objectStore('thumbnails').put({
                mediaId: mediaItem.id,
                thumbnail: mediaItem.thumbnail
            });
        }
        
        return new Promise((resolve, reject) => {
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    }

    async loadFromDatabase() {
        if (!this.db) return;
        
        const transaction = this.db.transaction(['media', 'thumbnails'], 'readonly');
        const mediaStore = transaction.objectStore('media');
        const thumbnailStore = transaction.objectStore('thumbnails');
        
        return new Promise((resolve, reject) => {
            const mediaRequest = mediaStore.getAll();
            const thumbnailRequest = thumbnailStore.getAll();
            
            Promise.all([
                new Promise((res, rej) => {
                    mediaRequest.onsuccess = () => res(mediaRequest.result);
                    mediaRequest.onerror = () => rej(mediaRequest.error);
                }),
                new Promise((res, rej) => {
                    thumbnailRequest.onsuccess = () => res(thumbnailRequest.result);
                    thumbnailRequest.onerror = () => rej(thumbnailRequest.error);
                })
            ]).then(([mediaItems, thumbnails]) => {
                // Restore media items (but they won't have file objects)
                mediaItems.forEach(item => {
                    item.status = 'stored'; // Indicate it's stored but file not available
                    this.mediaItems.set(item.id, item);
                });
                
                // Restore thumbnails
                thumbnails.forEach(thumb => {
                    this.thumbnailCache.set(thumb.mediaId, thumb.thumbnail);
                    const mediaItem = this.mediaItems.get(thumb.mediaId);
                    if (mediaItem) {
                        mediaItem.thumbnail = thumb.thumbnail;
                    }
                });
                
                this.updateMediaLibraryUI();
                resolve();
            }).catch(reject);
        });
    }

    updateMediaLibraryUI() {
        const mediaGrid = document.getElementById('media-grid');
        if (!mediaGrid) return;
        
        // Clear existing items
        mediaGrid.innerHTML = '';
        
        // Add media items
        for (const [id, mediaItem] of this.mediaItems) {
            const mediaElement = this.createMediaElement(mediaItem);
            mediaGrid.appendChild(mediaElement);
        }
        
        // Add empty state if no media
        if (this.mediaItems.size === 0) {
            mediaGrid.innerHTML = `
                <div class="drag-placeholder">
                    <div class="drag-placeholder-icon">📁</div>
                    <div class="drag-placeholder-text">
                        <p>No media imported yet</p>
                        <p>Drag and drop files here or click Import</p>
                        <button id="add-demo-content" class="demo-btn">Add Demo Content</button>
                    </div>
                </div>
            `;
            
            // Add demo content button handler
            const demoBtnElements = document.querySelectorAll('#add-demo-content');
            demoBtnElements.forEach(btn => {
                btn.addEventListener('click', () => this.addDemoContent());
            });
        }
    }

    createMediaElement(mediaItem) {
        const element = document.createElement('div');
        element.className = 'media-item';
        element.dataset.mediaId = mediaItem.id;
        element.draggable = true;
        
        const thumbnailSrc = mediaItem.thumbnail || this.getDefaultThumbnail(mediaItem.type);
        const duration = this.formatDuration(mediaItem.metadata.duration || 0);
        
        element.innerHTML = `
            <img class="media-thumbnail" src="${thumbnailSrc}" alt="${mediaItem.name}">
            <div class="media-info">
                <div class="media-name" title="${mediaItem.name}">${mediaItem.name}</div>
                ${duration ? `<div class="media-duration">${duration}</div>` : ''}
            </div>
            ${mediaItem.status === 'processing' ? '<div class="media-loading">⏳</div>' : ''}
        `;
        
        // Add event listeners
        element.addEventListener('click', () => {
            this.selectMedia(mediaItem.id);
        });
        
        element.addEventListener('dblclick', () => {
            this.addToTimeline(mediaItem.id);
        });
        
        element.addEventListener('dragstart', (event) => {
            event.dataTransfer.setData('application/json', JSON.stringify({
                type: 'media',
                mediaId: mediaItem.id
            }));
            event.dataTransfer.effectAllowed = 'copy';
        });
        
        return element;
    }

    getDefaultThumbnail(type) {
        const defaults = {
            video: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHZpZXdCb3g9IjAgMCA2NCA2NCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiBmaWxsPSIjMzMzIi8+Cjxwb2x5Z29uIHBvaW50cz0iMjQsMjAgMjQsNDQgNDIsMzIiIGZpbGw9IiNmZmYiLz4KPC9zdmc+',
            audio: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHZpZXdCb3g9IjAgMCA2NCA2NCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiBmaWxsPSIjNGNhZjUwIi8+Cjx0ZXh0IHg9IjMyIiB5PSIzNiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZmlsbD0iI2ZmZiIgZm9udC1zaXplPSIyNCI+4pmqPC90ZXh0Pgo8L3N2Zz4=',
            image: 'data:image/svg+xml;base64,PHN2ZyB3aWR0aD0iNjQiIGhlaWdodD0iNjQiIHZpZXdCb3g9IjAgMCA2NCA2NCIgZmlsbD0ibm9uZSIgeG1sbnM9Imh0dHA6Ly93d3cudzMub3JnLzIwMDAvc3ZnIj4KPHJlY3Qgd2lkdGg9IjY0IiBoZWlnaHQ9IjY0IiBmaWxsPSIjZmY5ODAwIi8+Cjx0ZXh0IHg9IjMyIiB5PSIzNiIgdGV4dC1hbmNob3I9Im1pZGRsZSIgZmlsbD0iI2ZmZiIgZm9udC1zaXplPSIyNCI+🖼</dGV4dD4KPC9zdmc+'
        };
        return defaults[type] || defaults.video;
    }

    selectMedia(mediaId) {
        // Remove previous selection
        document.querySelectorAll('.media-item.selected').forEach(el => {
            el.classList.remove('selected');
        });
        
        // Add selection to current item
        const element = document.querySelector(`[data-media-id="${mediaId}"]`);
        if (element) {
            element.classList.add('selected');
        }
        
        const mediaItem = this.mediaItems.get(mediaId);
        if (mediaItem) {
            this.dispatchEvent(new CustomEvent('mediaSelected', {
                detail: { mediaItem }
            }));
        }
    }

    addToTimeline(mediaId) {
        const mediaItem = this.mediaItems.get(mediaId);
        if (mediaItem) {
            this.dispatchEvent(new CustomEvent('addToTimeline', {
                detail: { mediaItem }
            }));
        }
    }

    getMediaItem(id) {
        return this.mediaItems.get(id);
    }

    getAllMedia() {
        return Array.from(this.mediaItems.values());
    }

    removeMedia(id) {
        const mediaItem = this.mediaItems.get(id);
        if (mediaItem) {
            // Revoke object URL
            if (mediaItem.url) {
                URL.revokeObjectURL(mediaItem.url);
            }
            
            // Remove from cache
            this.thumbnailCache.delete(id);
            this.mediaItems.delete(id);
            
            // Remove from database
            if (this.db) {
                const transaction = this.db.transaction(['media', 'thumbnails'], 'readwrite');
                transaction.objectStore('media').delete(id);
                transaction.objectStore('thumbnails').delete(id);
            }
            
            this.updateMediaLibraryUI();
            
            this.dispatchEvent(new CustomEvent('mediaRemoved', {
                detail: { mediaId: id }
            }));
        }
    }

    clear() {
        // Revoke all object URLs
        for (const mediaItem of this.mediaItems.values()) {
            if (mediaItem.url) {
                URL.revokeObjectURL(mediaItem.url);
            }
        }
        
        this.mediaItems.clear();
        this.thumbnailCache.clear();
        this.updateMediaLibraryUI();
    }

    formatDuration(seconds) {
        if (!seconds || seconds === 0) return '';
        
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        
        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        } else {
            return `${minutes}:${secs.toString().padStart(2, '0')}`;
        }
    }

    generateId() {
        return 'media_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    serialize() {
        const serialized = {};
        for (const [id, mediaItem] of this.mediaItems) {
            serialized[id] = {
                ...mediaItem,
                file: null, // Don't serialize the File object
                url: null   // Don't serialize the blob URL
            };
        }
        return serialized;
    }

    async deserialize(data) {
        this.clear();
        
        for (const [id, mediaData] of Object.entries(data)) {
            mediaData.status = 'stored'; // Mark as stored but file not available
            this.mediaItems.set(id, mediaData);
        }
        
        this.updateMediaLibraryUI();
    }

    async addDemoContent() {
        try {
            // Create demo video content
            await this.createDemoVideoContent();
            
            // Create demo image content
            await this.createDemoImageContent();
            
            // Create demo audio content (placeholder)
            await this.createDemoAudioContent();
            
            this.dispatchEvent(new CustomEvent('demoContentAdded'));
            
        } catch (error) {
            console.error('Failed to add demo content:', error);
        }
    }

    async createDemoVideoContent() {
        const mediaId = this.generateId();
        const mediaItem = {
            id: mediaId,
            name: 'Demo Video.mp4',
            type: 'video',
            mimeType: 'video/mp4',
            size: 1024000, // 1MB placeholder
            file: null,
            url: null,
            metadata: {
                duration: 10,
                width: 1920,
                height: 1080,
                aspectRatio: 16/9,
                hasAudio: true
            },
            thumbnail: await this.createDemoVideoThumbnail(),
            dateAdded: Date.now(),
            status: 'ready',
            isDemoContent: true
        };
        
        this.mediaItems.set(mediaId, mediaItem);
        this.updateMediaLibraryUI();
        
        this.dispatchEvent(new CustomEvent('mediaAdded', { 
            detail: { mediaItem } 
        }));
    }

    async createDemoImageContent() {
        const mediaId = this.generateId();
        const mediaItem = {
            id: mediaId,
            name: 'Demo Image.jpg',
            type: 'image',
            mimeType: 'image/jpeg',
            size: 512000, // 512KB placeholder
            file: null,
            url: null,
            metadata: {
                width: 1920,
                height: 1080,
                aspectRatio: 16/9
            },
            thumbnail: await this.createDemoImageThumbnail(),
            dateAdded: Date.now(),
            status: 'ready',
            isDemoContent: true
        };
        
        this.mediaItems.set(mediaId, mediaItem);
        this.updateMediaLibraryUI();
        
        this.dispatchEvent(new CustomEvent('mediaAdded', { 
            detail: { mediaItem } 
        }));
    }

    async createDemoAudioContent() {
        const mediaId = this.generateId();
        const mediaItem = {
            id: mediaId,
            name: 'Demo Audio.mp3',
            type: 'audio',
            mimeType: 'audio/mpeg',
            size: 256000, // 256KB placeholder
            file: null,
            url: null,
            metadata: {
                duration: 30,
                sampleRate: 48000,
                channels: 2
            },
            thumbnail: await this.createDemoAudioThumbnail(),
            dateAdded: Date.now(),
            status: 'ready',
            isDemoContent: true
        };
        
        this.mediaItems.set(mediaId, mediaItem);
        this.updateMediaLibraryUI();
        
        this.dispatchEvent(new CustomEvent('mediaAdded', { 
            detail: { mediaItem } 
        }));
    }

    async createDemoVideoThumbnail() {
        return new Promise((resolve) => {
            const canvas = document.createElement('canvas');
            canvas.width = 160;
            canvas.height = 90;
            const ctx = canvas.getContext('2d');
            
            // Create gradient background
            const gradient = ctx.createLinearGradient(0, 0, 160, 90);
            gradient.addColorStop(0, '#2196F3');
            gradient.addColorStop(1, '#1976D2');
            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, 160, 90);
            
            // Add play icon
            ctx.fillStyle = 'white';
            ctx.beginPath();
            ctx.moveTo(55, 30);
            ctx.lineTo(55, 60);
            ctx.lineTo(80, 45);
            ctx.closePath();
            ctx.fill();
            
            // Add "DEMO" text
            ctx.fillStyle = 'white';
            ctx.font = 'bold 12px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('DEMO VIDEO', 80, 75);
            
            resolve(canvas.toDataURL('image/jpeg', 0.8));
        });
    }

    async createDemoImageThumbnail() {
        return new Promise((resolve) => {
            const canvas = document.createElement('canvas');
            canvas.width = 160;
            canvas.height = 90;
            const ctx = canvas.getContext('2d');
            
            // Create colorful gradient
            const gradient = ctx.createRadialGradient(80, 45, 10, 80, 45, 60);
            gradient.addColorStop(0, '#FF9800');
            gradient.addColorStop(0.5, '#FF5722');
            gradient.addColorStop(1, '#E91E63');
            ctx.fillStyle = gradient;
            ctx.fillRect(0, 0, 160, 90);
            
            // Add image icon
            ctx.fillStyle = 'white';
            ctx.font = '20px Arial';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('🖼️', 80, 35);
            
            ctx.font = 'bold 12px Arial';
            ctx.fillText('DEMO IMAGE', 80, 65);
            
            resolve(canvas.toDataURL('image/jpeg', 0.8));
        });
    }

    async createDemoAudioThumbnail() {
        return new Promise((resolve) => {
            const canvas = document.createElement('canvas');
            canvas.width = 160;
            canvas.height = 90;
            const ctx = canvas.getContext('2d');
            
            ctx.fillStyle = '#4CAF50';
            ctx.fillRect(0, 0, 160, 90);
            
            // Add waveform visualization
            ctx.strokeStyle = 'white';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < 160; i += 4) {
                const amplitude = Math.sin(i * 0.1) * 15 + Math.random() * 10;
                ctx.moveTo(i, 45 - amplitude);
                ctx.lineTo(i, 45 + amplitude);
            }
            ctx.stroke();
            
            // Add text
            ctx.fillStyle = 'white';
            ctx.font = 'bold 12px Arial';
            ctx.textAlign = 'center';
            ctx.fillText('DEMO AUDIO', 80, 75);
            
            resolve(canvas.toDataURL('image/jpeg', 0.8));
        });
    }

    // Worker code for thumbnail generation
    getThumbnailWorkerCode() {
        return `
            // Import OffscreenCanvas for worker environment
            self.onmessage = async function(event) {
                const { requestId, file, type, url } = event.data;
                
                try {
                    let thumbnail = null;
                    
                    if (type === 'video') {
                        thumbnail = await generateVideoThumbnail(file);
                    } else if (type === 'image') {
                        thumbnail = await generateImageThumbnail(file);
                    } else if (type === 'audio') {
                        thumbnail = await generateAudioThumbnail();
                    }
                    
                    self.postMessage({
                        requestId,
                        thumbnail
                    });
                } catch (error) {
                    self.postMessage({
                        requestId,
                        error: error.message
                    });
                }
            };

            async function generateVideoThumbnail(file) {
                // Create a placeholder thumbnail for video files
                // In a real implementation, this would use WebCodecs VideoDecoder
                const canvas = new OffscreenCanvas(160, 90);
                const ctx = canvas.getContext('2d');
                
                // Create gradient background
                const gradient = ctx.createLinearGradient(0, 0, 160, 90);
                gradient.addColorStop(0, '#2196F3');
                gradient.addColorStop(1, '#1976D2');
                ctx.fillStyle = gradient;
                ctx.fillRect(0, 0, 160, 90);
                
                // Add play icon
                ctx.fillStyle = 'white';
                ctx.beginPath();
                ctx.moveTo(60, 35);
                ctx.lineTo(60, 55);
                ctx.lineTo(80, 45);
                ctx.closePath();
                ctx.fill();
                
                // Add file name (truncated)
                const fileName = file.name.length > 15 ? file.name.substring(0, 12) + '...' : file.name;
                ctx.fillStyle = 'white';
                ctx.font = '10px Arial';
                ctx.textAlign = 'center';
                ctx.fillText(fileName, 80, 75);
                
                const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
                return URL.createObjectURL(blob);
            }

            async function generateImageThumbnail(file) {
                try {
                    // Create ImageBitmap from file (works in workers)
                    const imageBitmap = await createImageBitmap(file);
                    
                    const canvas = new OffscreenCanvas(160, 90);
                    const ctx = canvas.getContext('2d');
                    
                    const aspectRatio = imageBitmap.width / imageBitmap.height;
                    let drawWidth = 160;
                    let drawHeight = 90;
                    let offsetX = 0;
                    let offsetY = 0;
                    
                    if (aspectRatio > 160 / 90) {
                        drawHeight = 160 / aspectRatio;
                        offsetY = (90 - drawHeight) / 2;
                    } else {
                        drawWidth = 90 * aspectRatio;
                        offsetX = (160 - drawWidth) / 2;
                    }
                    
                    ctx.fillStyle = '#000';
                    ctx.fillRect(0, 0, 160, 90);
                    ctx.drawImage(imageBitmap, offsetX, offsetY, drawWidth, drawHeight);
                    
                    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
                    imageBitmap.close();
                    
                    return URL.createObjectURL(blob);
                } catch (error) {
                    return await generatePlaceholderThumbnail(file, '#FF9800', '🖼️');
                }
            }

            async function generateAudioThumbnail() {
                return await generatePlaceholderThumbnail({ name: 'Audio' }, '#4CAF50', '♪');
            }
            
            async function generatePlaceholderThumbnail(file, color, icon) {
                const canvas = new OffscreenCanvas(160, 90);
                const ctx = canvas.getContext('2d');
                
                ctx.fillStyle = color;
                ctx.fillRect(0, 0, 160, 90);
                
                ctx.fillStyle = 'white';
                ctx.font = '24px Arial';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(icon, 80, 35);
                
                if (file && file.name) {
                    const fileName = file.name.length > 15 ? file.name.substring(0, 12) + '...' : file.name;
                    ctx.font = '10px Arial';
                    ctx.fillText(fileName, 80, 65);
                }
                
                const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
                return URL.createObjectURL(blob);
            }
        `;
    }

    // Worker code for metadata extraction
    getMetadataWorkerCode() {
        return `
            self.onmessage = async function(event) {
                const { requestId, file, type } = event.data;
                
                try {
                    let metadata = {};
                    
                    if (type === 'video') {
                        metadata = await extractVideoMetadata(file);
                    } else if (type === 'audio') {
                        metadata = await extractAudioMetadata(file);
                    } else if (type === 'image') {
                        metadata = await extractImageMetadata(file);
                    }
                    
                    self.postMessage({
                        requestId,
                        metadata
                    });
                } catch (error) {
                    self.postMessage({
                        requestId,
                        error: error.message
                    });
                }
            };

            async function extractVideoMetadata(file) {
                // For now, return default metadata for video files
                // In a real implementation, this would use WebCodecs to parse the file
                return {
                    duration: 10, // Default 10 seconds
                    width: 1920,
                    height: 1080,
                    aspectRatio: 16/9,
                    hasAudio: true,
                    size: file.size,
                    type: 'video'
                };
            }

            async function extractAudioMetadata(file) {
                // For now, return default metadata for audio files
                // In a real implementation, this would parse the audio file headers
                return {
                    duration: 60, // Default 60 seconds
                    sampleRate: 48000,
                    channels: 2,
                    size: file.size,
                    type: 'audio'
                };
            }

            async function extractImageMetadata(file) {
                try {
                    // Use createImageBitmap which works in workers
                    const imageBitmap = await createImageBitmap(file);
                    const metadata = {
                        width: imageBitmap.width,
                        height: imageBitmap.height,
                        aspectRatio: imageBitmap.width / imageBitmap.height,
                        size: file.size,
                        type: 'image'
                    };
                    
                    imageBitmap.close();
                    return metadata;
                } catch (error) {
                    // Fallback metadata
                    return {
                        width: 1920,
                        height: 1080,
                        aspectRatio: 16/9,
                        size: file.size,
                        type: 'image'
                    };
                }
            }
        `;
    }

    handleThumbnailWorkerMessage(data) {
        // This is handled by the promise in generateThumbnail
    }

    handleMetadataWorkerMessage(data) {
        // This is handled by the promise in extractMetadata
    }

    destroy() {
        // Clean up workers
        if (this.workers.thumbnail) {
            this.workers.thumbnail.terminate();
        }
        if (this.workers.metadata) {
            this.workers.metadata.terminate();
        }
        
        // Clean up resources
        this.clear();
        
        // Close database
        if (this.db) {
            this.db.close();
        }
    }
}
