/**
 * Timeline Module
 * Handles timeline logic, clip manipulation, and keyframe animation
 */

export class Timeline extends EventTarget {
    constructor() {
        super();
        this.tracks = new Map();
        this.clips = new Map();
        this.selectedClips = new Set();
        this.playhead = 0;
        this.duration = 0;
        this.zoom = 1;
        this.pixelsPerSecond = 50;
        this.snapDistance = 10;
        this.isPlaying = false;
        
        // Timeline UI elements
        this.container = null;
        this.tracksContainer = null;
        this.ruler = null;
        this.playheadElement = null;
        
        // Drag and drop state
        this.dragState = {
            isDragging: false,
            dragType: null, // 'clip', 'resize-left', 'resize-right'
            dragClip: null,
            startPosition: null,
            originalPosition: null,
            originalDuration: null
        };
        
        this.initializeTimeline();
        this.setupEventListeners();
    }

    initializeTimeline() {
        this.container = document.querySelector('.timeline-wrapper');
        this.tracksContainer = document.getElementById('timeline-tracks');
        this.ruler = document.getElementById('timeline-ruler');
        this.playheadElement = document.getElementById('timeline-playhead');
        
        if (!this.container || !this.tracksContainer || !this.ruler) {
            console.error('Timeline elements not found');
            return;
        }
        
        // Create default tracks
        this.createTrack('video1', 'video', 'Video 1');
        this.createTrack('audio1', 'audio', 'Audio 1');
        
        // Initialize ruler
        this.updateRuler();
        this.updatePlayhead();
    }

    setupEventListeners() {
        // Timeline controls
        document.getElementById('add-video-track')?.addEventListener('click', () => {
            this.addVideoTrack();
        });
        
        document.getElementById('add-audio-track')?.addEventListener('click', () => {
            this.addAudioTrack();
        });
        
        document.getElementById('zoom-in')?.addEventListener('click', () => {
            this.zoomIn();
        });
        
        document.getElementById('zoom-out')?.addEventListener('click', () => {
            this.zoomOut();
        });
        
        document.getElementById('timeline-zoom')?.addEventListener('input', (event) => {
            this.setZoom(parseFloat(event.target.value));
        });

        // Timeline click for playhead positioning
        this.container?.addEventListener('click', (event) => {
            if (event.target === this.container || event.target.classList.contains('timeline-track')) {
                this.handleTimelineClick(event);
            }
        });

        // Drag and drop
        this.tracksContainer?.addEventListener('dragover', (event) => {
            event.preventDefault();
            this.handleDragOver(event);
        });

        this.tracksContainer?.addEventListener('drop', (event) => {
            event.preventDefault();
            this.handleDrop(event);
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (event) => {
            this.handleKeyboard(event);
        });

        // Mouse events for clip manipulation
        this.tracksContainer?.addEventListener('mousedown', (event) => {
            // Ignore mousedown that originates on the ruler area (sticky) or controls
            if (event.target.closest('.track-header')) return;
            this.handleMouseDown(event);
        });

        document.addEventListener('mousemove', (event) => {
            this.handleMouseMove(event);
        });

        document.addEventListener('mouseup', (event) => {
            this.handleMouseUp(event);
        });
    }

    createTrack(id, type, name) {
        const track = {
            id,
            type,
            name,
            clips: [],
            muted: false,
            locked: false,
            visible: true,
            height: 60
        };
        
        this.tracks.set(id, track);
        this.createTrackElement(track);
        
        return track;
    }

    createTrackElement(track) {
        const trackElement = document.createElement('div');
        trackElement.className = `timeline-track ${track.type}-track`;
        trackElement.dataset.trackId = track.id;
        
        trackElement.innerHTML = `
            <div class="track-header">
                <span class="track-name">${track.name}</span>
                <div class="track-controls">
                    <button class="track-control ${track.muted ? 'active' : ''}" 
                            data-action="mute" title="Mute">M</button>
                    <button class="track-control ${track.locked ? 'active' : ''}" 
                            data-action="lock" title="Lock">🔒</button>
                    <button class="track-control ${!track.visible ? 'active' : ''}" 
                            data-action="visibility" title="Hide">👁</button>
                </div>
            </div>
            <div class="track-content"></div>
        `;
        
        this.tracksContainer.appendChild(trackElement);
        
        // Add track control listeners
        trackElement.addEventListener('click', (event) => {
            if (event.target.classList.contains('track-control')) {
                this.handleTrackControl(track.id, event.target.dataset.action);
            }
        });
        
        return trackElement;
    }

    addVideoTrack() {
        const trackId = 'video' + (this.getTracksByType('video').length + 1);
        const trackName = 'Video ' + (this.getTracksByType('video').length + 1);
        this.createTrack(trackId, 'video', trackName);
        this.dispatchTimelineChanged();
    }

    addAudioTrack() {
        const trackId = 'audio' + (this.getTracksByType('audio').length + 1);
        const trackName = 'Audio ' + (this.getTracksByType('audio').length + 1);
        this.createTrack(trackId, 'audio', trackName);
        this.dispatchTimelineChanged();
    }

    addClip(mediaItem, trackId, startTime = null) {
        const track = this.tracks.get(trackId);
        if (!track) {
            console.error('Track not found:', trackId);
            return null;
        }
        
        // Determine appropriate track if not specified
        if (!trackId) {
            trackId = this.getAppropriateTrack(mediaItem.type);
        }
        
        // Calculate start time if not provided
        if (startTime === null) {
            startTime = this.getNextAvailableTime(trackId);
        }
        
        const clipId = this.generateClipId();
        const clip = {
            id: clipId,
            mediaId: mediaItem.id,
            trackId: trackId,
            startTime: startTime,
            duration: mediaItem.metadata.duration || 5, // Default 5 seconds for images
            trimStart: 0,
            trimEnd: mediaItem.metadata.duration || 5,
            properties: {
                volume: 1,
                opacity: 1,
                position: { x: 0, y: 0 },
                scale: { x: 1, y: 1 },
                rotation: 0,
                effects: []
            },
            keyframes: new Map(),
            selected: false
        };
        
        this.clips.set(clipId, clip);
        track.clips.push(clipId);
        
        // Update timeline duration
        this.updateDuration();
        
        // Create clip element
        this.createClipElement(clip, mediaItem);
        
        // Update ruler
        this.updateRuler();
        
        this.dispatchTimelineChanged();
        
        return clip;
    }

    createClipElement(clip, mediaItem) {
        const trackElement = this.tracksContainer.querySelector(`[data-track-id="${clip.trackId}"]`);
        if (!trackElement) return;
        
        const trackContent = trackElement.querySelector('.track-content');
        
        const clipElement = document.createElement('div');
        clipElement.className = `timeline-clip ${mediaItem.type}`;
        clipElement.dataset.clipId = clip.id;
        // Use custom mouse-based dragging. Disable native HTML5 drag to avoid interference.
        clipElement.draggable = false;
        
        // Position and size the clip
        const leftPosition = clip.startTime * this.pixelsPerSecond * this.zoom + 120; // 120px for track header
        const width = clip.duration * this.pixelsPerSecond * this.zoom;
        
        clipElement.style.left = leftPosition + 'px';
        clipElement.style.width = width + 'px';
        
        clipElement.innerHTML = `
            <div class="clip-resize-handle left"></div>
            <div class="clip-content">
                <img class="clip-thumbnail" src="${mediaItem.thumbnail || ''}" alt="">
                <div class="clip-info">
                    <div class="clip-name">${mediaItem.name}</div>
                    <div class="clip-duration">${this.formatDuration(clip.duration)}</div>
                </div>
            </div>
            <div class="clip-resize-handle right"></div>
        `;
        
        trackContent.appendChild(clipElement);
        
        // Add event listeners
        clipElement.addEventListener('click', (event) => {
            event.stopPropagation();
            this.selectClip(clip.id, event.ctrlKey || event.metaKey);
        });
        
        // Note: We intentionally do not use HTML5 dragstart here because
        // it conflicts with our custom timeline drag logic.
        
        return clipElement;
    }

    selectClip(clipId, multiSelect = false) {
        if (!multiSelect) {
            this.clearSelection();
        }
        
        const clip = this.clips.get(clipId);
        if (!clip) return;
        
        clip.selected = true;
        this.selectedClips.add(clipId);
        
        const clipElement = this.tracksContainer.querySelector(`[data-clip-id="${clipId}"]`);
        if (clipElement) {
            clipElement.classList.add('selected');
        }
        
        this.dispatchEvent(new CustomEvent('clipSelected', {
            detail: { clip, selectedClips: Array.from(this.selectedClips) }
        }));
    }

    clearSelection() {
        for (const clipId of this.selectedClips) {
            const clip = this.clips.get(clipId);
            if (clip) {
                clip.selected = false;
            }
            
            const clipElement = this.tracksContainer.querySelector(`[data-clip-id="${clipId}"]`);
            if (clipElement) {
                clipElement.classList.remove('selected');
            }
        }
        
        this.selectedClips.clear();
    }

    deleteSelectedClips() {
        for (const clipId of this.selectedClips) {
            this.deleteClip(clipId);
        }
        this.clearSelection();
    }

    deleteClip(clipId) {
        const clip = this.clips.get(clipId);
        if (!clip) return;
        
        // Remove from track
        const track = this.tracks.get(clip.trackId);
        if (track) {
            track.clips = track.clips.filter(id => id !== clipId);
        }
        
        // Remove clip element
        const clipElement = this.tracksContainer.querySelector(`[data-clip-id="${clipId}"]`);
        if (clipElement) {
            clipElement.remove();
        }
        
        // Remove from clips map
        this.clips.delete(clipId);
        this.selectedClips.delete(clipId);
        
        this.updateDuration();
        this.dispatchTimelineChanged();
    }

    splitClip(clipId, splitTime) {
        const clip = this.clips.get(clipId);
        if (!clip || splitTime <= clip.startTime || splitTime >= clip.startTime + clip.duration) {
            return null;
        }
        
        const leftDuration = splitTime - clip.startTime;
        const rightDuration = clip.duration - leftDuration;
        
        // Modify original clip (left part)
        clip.duration = leftDuration;
        clip.trimEnd = clip.trimStart + leftDuration;
        
        // Create new clip (right part)
        const rightClipId = this.generateClipId();
        const rightClip = {
            ...clip,
            id: rightClipId,
            startTime: splitTime,
            duration: rightDuration,
            trimStart: clip.trimStart + leftDuration,
            trimEnd: clip.trimEnd,
            selected: false
        };
        
        this.clips.set(rightClipId, rightClip);
        
        const track = this.tracks.get(clip.trackId);
        if (track) {
            track.clips.push(rightClipId);
        }
        
        // Update clip elements
        this.updateClipElements();
        
        this.dispatchTimelineChanged();
        
        return rightClip;
    }

    moveClip(clipId, newStartTime, newTrackId = null) {
        const clip = this.clips.get(clipId);
        if (!clip) return;
        
        // Handle track change
        if (newTrackId && newTrackId !== clip.trackId) {
            // Remove from old track
            const oldTrack = this.tracks.get(clip.trackId);
            if (oldTrack) {
                oldTrack.clips = oldTrack.clips.filter(id => id !== clipId);
            }
            
            // Add to new track
            const newTrack = this.tracks.get(newTrackId);
            if (newTrack) {
                newTrack.clips.push(clipId);
                clip.trackId = newTrackId;
            }
        }
        
        clip.startTime = Math.max(0, newStartTime);
        
        this.updateClipElements();
        this.updateDuration();
        this.dispatchTimelineChanged();
    }

    resizeClip(clipId, newDuration, resizeFromStart = false) {
        const clip = this.clips.get(clipId);
        if (!clip) return;
        
        const maxDuration = clip.trimEnd - clip.trimStart;
        newDuration = Math.max(0.1, Math.min(newDuration, maxDuration));
        
        if (resizeFromStart) {
            const durationChange = clip.duration - newDuration;
            clip.startTime += durationChange;
            clip.trimStart += durationChange;
        } else {
            clip.trimEnd = clip.trimStart + newDuration;
        }
        
        clip.duration = newDuration;
        
        this.updateClipElements();
        this.updateDuration();
        this.dispatchTimelineChanged();
    }

    updateClipElements() {
        for (const [clipId, clip] of this.clips) {
            const clipElement = this.tracksContainer.querySelector(`[data-clip-id="${clipId}"]`);
            if (clipElement) {
                const leftPosition = clip.startTime * this.pixelsPerSecond * this.zoom + 120;
                const width = clip.duration * this.pixelsPerSecond * this.zoom;
                
                clipElement.style.left = leftPosition + 'px';
                clipElement.style.width = width + 'px';
                
                // Update duration display
                const durationElement = clipElement.querySelector('.clip-duration');
                if (durationElement) {
                    durationElement.textContent = this.formatDuration(clip.duration);
                }
            }
        }
    }

    setZoom(zoomLevel) {
        this.zoom = Math.max(0.1, Math.min(5, zoomLevel));
        
        // Update zoom slider
        const zoomSlider = document.getElementById('timeline-zoom');
        if (zoomSlider) {
            zoomSlider.value = this.zoom;
        }
        
        this.updateRuler();
        this.updateClipElements();
        this.updatePlayhead();
    }

    zoomIn() {
        this.setZoom(this.zoom * 1.2);
    }

    zoomOut() {
        this.setZoom(this.zoom / 1.2);
    }

    updateRuler() {
        if (!this.ruler) return;
        
        const rulerWidth = Math.max(1000, Math.ceil(this.duration * this.pixelsPerSecond * this.zoom + 200));
        this.ruler.style.width = rulerWidth + 'px';
        
        // Clear existing ticks
        this.ruler.innerHTML = '';
        
        const secondInterval = Math.max(1, Math.round(50 / (this.pixelsPerSecond * this.zoom)));
        const majorInterval = secondInterval * 5;
        
        for (let time = 0; time <= this.duration + 10; time += secondInterval) {
            const tick = document.createElement('div');
            tick.className = time % majorInterval === 0 ? 'timeline-tick major' : 'timeline-tick';
            tick.style.left = (time * this.pixelsPerSecond * this.zoom + 120) + 'px';
            
            if (time % majorInterval === 0) {
                tick.dataset.time = this.formatTimecode(time);
            }
            
            this.ruler.appendChild(tick);
        }
    }

    updateDuration() {
        let maxTime = 0;
        
        for (const clip of this.clips.values()) {
            const clipEnd = clip.startTime + clip.duration;
            if (clipEnd > maxTime) {
                maxTime = clipEnd;
            }
        }
        
        this.duration = Math.max(maxTime, 10); // Minimum 10 seconds
    }

    setPlayhead(time) {
        this.playhead = Math.max(0, Math.min(time, this.duration));
        this.updatePlayhead();
        
        this.dispatchEvent(new CustomEvent('playheadMoved', {
            detail: { time: this.playhead }
        }));
    }

    updatePlayhead() {
        if (!this.playheadElement) return;
        
        const leftPosition = this.playhead * this.pixelsPerSecond * this.zoom + 120;
        this.playheadElement.style.left = leftPosition + 'px';
    }

    handleTimelineClick(event) {
        const rect = this.container.getBoundingClientRect();
        const scrollLeft = this.container.scrollLeft || 0;
        const clickX = (event.clientX - rect.left) + scrollLeft - 120; // Account for header and scroll
        const time = clickX / (this.pixelsPerSecond * this.zoom);
        
        this.setPlayhead(Math.max(0, time));
    }

    handleTrackControl(trackId, action) {
        const track = this.tracks.get(trackId);
        if (!track) return;
        
        switch (action) {
            case 'mute':
                track.muted = !track.muted;
                break;
            case 'lock':
                track.locked = !track.locked;
                break;
            case 'visibility':
                track.visible = !track.visible;
                break;
        }
        
        // Update track element
        const trackElement = this.tracksContainer.querySelector(`[data-track-id="${trackId}"]`);
        if (trackElement) {
            const controlButton = trackElement.querySelector(`[data-action="${action}"]`);
            if (controlButton) {
                controlButton.classList.toggle('active');
            }
        }
        
        this.dispatchTimelineChanged();
    }

    handleDragOver(event) {
        event.preventDefault();
        
        const rect = event.target.getBoundingClientRect();
        const trackElement = event.target.closest('.timeline-track');
        
        if (trackElement) {
            trackElement.classList.add('drag-over');
        }
    }

    handleDrop(event) {
        event.preventDefault();
        
        // Remove drag-over class
        document.querySelectorAll('.timeline-track.drag-over').forEach(el => {
            el.classList.remove('drag-over');
        });
        
        const trackElement = event.target.closest('.timeline-track');
        if (!trackElement) return;
        
        const trackId = trackElement.dataset.trackId;
        const track = this.tracks.get(trackId);
        if (!track) return;
        
        try {
            const data = JSON.parse(event.dataTransfer.getData('application/json'));
            
            if (data.type === 'media') {
                // Handle media drop from media library
                const mediaItem = window.videoEditor.modules.mediaManager.getMediaItem(data.mediaId);
                if (mediaItem) {
                    const rect = this.container.getBoundingClientRect();
                    const dropX = event.clientX - rect.left - 120;
                    const dropTime = Math.max(0, dropX / (this.pixelsPerSecond * this.zoom));
                    
                    this.addClip(mediaItem, trackId, dropTime);
                }
            }
        } catch (error) {
            console.error('Error handling drop:', error);
        }
    }

    handleKeyboard(event) {
        if (event.target.matches('input, textarea')) return;
        
        switch (event.key) {
            case 'Delete':
            case 'Backspace':
                event.preventDefault();
                this.deleteSelectedClips();
                break;
            case 'c':
                if (event.ctrlKey || event.metaKey) {
                    event.preventDefault();
                    this.copySelectedClips();
                }
                break;
            case 'v':
                if (event.ctrlKey || event.metaKey) {
                    event.preventDefault();
                    this.pasteClips();
                }
                break;
            case 'a':
                if (event.ctrlKey || event.metaKey) {
                    event.preventDefault();
                    this.selectAllClips();
                }
                break;
        }
    }

    handleMouseDown(event) {
        const clipElement = event.target.closest('.timeline-clip');
        if (!clipElement) return;
        
        const clipId = clipElement.dataset.clipId;
        const clip = this.clips.get(clipId);
        if (!clip) return;
        
        this.dragState.isDragging = true;
        this.dragState.dragClip = clip;
        this.dragState.startPosition = { x: event.clientX, y: event.clientY };
        this.dragState.originalPosition = clip.startTime;
        this.dragState.originalDuration = clip.duration;
        
        // Determine drag type
        if (event.target.classList.contains('clip-resize-handle')) {
            this.dragState.dragType = event.target.classList.contains('left') ? 'resize-left' : 'resize-right';
        } else {
            this.dragState.dragType = 'clip';
        }
        
        event.preventDefault();
        clipElement.classList.add('dragging');
    }

    handleMouseMove(event) {
        if (!this.dragState.isDragging) return;
        
        const deltaX = event.clientX - this.dragState.startPosition.x;
        const deltaTime = deltaX / (this.pixelsPerSecond * this.zoom);
        
        switch (this.dragState.dragType) {
            case 'clip':
                const newStartTime = this.dragState.originalPosition + deltaTime;
                this.dragState.dragClip.startTime = Math.max(0, newStartTime);
                break;
                
            case 'resize-left':
                const newDuration = this.dragState.originalDuration - deltaTime;
                if (newDuration > 0.1) {
                    this.dragState.dragClip.duration = newDuration;
                    this.dragState.dragClip.startTime = this.dragState.originalPosition + deltaTime;
                }
                break;
                
            case 'resize-right':
                const rightNewDuration = this.dragState.originalDuration + deltaTime;
                if (rightNewDuration > 0.1) {
                    this.dragState.dragClip.duration = rightNewDuration;
                }
                break;
        }
        
        this.updateClipElements();
    }

    handleMouseUp(event) {
        if (!this.dragState.isDragging) return;
        
        const clipElement = this.tracksContainer.querySelector(`[data-clip-id="${this.dragState.dragClip.id}"]`);
        if (clipElement) {
            clipElement.classList.remove('dragging');
        }
        
        this.updateDuration();
        this.dispatchTimelineChanged();
        
        // Reset drag state
        this.dragState = {
            isDragging: false,
            dragType: null,
            dragClip: null,
            startPosition: null,
            originalPosition: null,
            originalDuration: null
        };
    }

    // Utility methods
    getTracksByType(type) {
        return Array.from(this.tracks.values()).filter(track => track.type === type);
    }

    getAppropriateTrack(mediaType) {
        const tracks = this.getTracksByType(mediaType === 'image' ? 'video' : mediaType);
        return tracks.length > 0 ? tracks[0].id : null;
    }

    getNextAvailableTime(trackId) {
        const track = this.tracks.get(trackId);
        if (!track) return 0;
        
        let maxTime = 0;
        for (const clipId of track.clips) {
            const clip = this.clips.get(clipId);
            if (clip) {
                const clipEnd = clip.startTime + clip.duration;
                if (clipEnd > maxTime) {
                    maxTime = clipEnd;
                }
            }
        }
        
        return maxTime;
    }

    generateClipId() {
        return 'clip_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    formatDuration(seconds) {
        const minutes = Math.floor(seconds / 60);
        const secs = Math.floor(seconds % 60);
        return `${minutes}:${secs.toString().padStart(2, '0')}`;
    }

    formatTimecode(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        
        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        } else {
            return `${minutes}:${secs.toString().padStart(2, '0')}`;
        }
    }

    hasContent() {
        return this.clips.size > 0;
    }

    getPlaybackInfo() {
        return {
            duration: this.duration,
            currentTime: this.playhead,
            clips: Array.from(this.clips.values())
        };
    }

    getActiveClipsAtTime(time) {
        const activeClips = [];
        
        for (const clip of this.clips.values()) {
            if (time >= clip.startTime && time < clip.startTime + clip.duration) {
                const track = this.tracks.get(clip.trackId);
                if (track && track.visible && !track.muted) {
                    activeClips.push({
                        ...clip,
                        trackType: track.type,
                        localTime: time - clip.startTime
                    });
                }
            }
        }
        
        return activeClips.sort((a, b) => {
            // Sort by track type (video first, then audio)
            if (a.trackType !== b.trackType) {
                return a.trackType === 'video' ? -1 : 1;
            }
            return 0;
        });
    }

    clear() {
        this.clips.clear();
        this.selectedClips.clear();
        this.playhead = 0;
        this.duration = 0;
        
        // Clear all tracks except default ones
        for (const [trackId, track] of this.tracks) {
            track.clips = [];
        }
        
        // Clear track elements
        const trackElements = this.tracksContainer.querySelectorAll('.timeline-clip');
        trackElements.forEach(element => element.remove());
        
        this.updateRuler();
        this.updatePlayhead();
        this.dispatchTimelineChanged();
    }

    serialize() {
        const data = {
            tracks: Object.fromEntries(this.tracks),
            clips: Object.fromEntries(this.clips),
            duration: this.duration,
            zoom: this.zoom
        };
        return data;
    }

    async deserialize(data) {
        this.clear();
        
        if (data.tracks) {
            this.tracks = new Map(Object.entries(data.tracks));
        }
        
        if (data.clips) {
            this.clips = new Map(Object.entries(data.clips));
        }
        
        this.duration = data.duration || 0;
        this.zoom = data.zoom || 1;
        
        // Recreate track elements
        this.tracksContainer.innerHTML = '';
        for (const track of this.tracks.values()) {
            this.createTrackElement(track);
        }
        
        // Recreate clip elements
        for (const clip of this.clips.values()) {
            const mediaItem = window.videoEditor.modules.mediaManager.getMediaItem(clip.mediaId);
            if (mediaItem) {
                this.createClipElement(clip, mediaItem);
            }
        }
        
        this.setZoom(this.zoom);
        this.updateDuration();
        this.updateRuler();
        this.updatePlayhead();
    }

    dispatchTimelineChanged() {
        this.dispatchEvent(new CustomEvent('timelineChanged', {
            detail: {
                duration: this.duration,
                clipCount: this.clips.size,
                tracks: Array.from(this.tracks.values())
            }
        }));
    }

    handleResize() {
        this.updateRuler();
        this.updateClipElements();
        this.updatePlayhead();
    }

    // Additional utility methods for copy/paste
    copySelectedClips() {
        const clipsToCopy = Array.from(this.selectedClips).map(id => this.clips.get(id));
        localStorage.setItem('copiedClips', JSON.stringify(clipsToCopy));
    }

    pasteClips() {
        try {
            const copiedClips = JSON.parse(localStorage.getItem('copiedClips') || '[]');
            
            for (const clipData of copiedClips) {
                const newClipId = this.generateClipId();
                const newClip = {
                    ...clipData,
                    id: newClipId,
                    startTime: this.playhead,
                    selected: false
                };
                
                this.clips.set(newClipId, newClip);
                
                const track = this.tracks.get(newClip.trackId);
                if (track) {
                    track.clips.push(newClipId);
                }
                
                // Create clip element
                const mediaItem = window.videoEditor.modules.mediaManager.getMediaItem(newClip.mediaId);
                if (mediaItem) {
                    this.createClipElement(newClip, mediaItem);
                }
            }
            
            this.updateDuration();
            this.dispatchTimelineChanged();
        } catch (error) {
            console.error('Failed to paste clips:', error);
        }
    }

    selectAllClips() {
        this.clearSelection();
        for (const clipId of this.clips.keys()) {
            this.selectClip(clipId, true);
        }
    }
}
