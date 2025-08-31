/**
 * Main Application Entry Point
 * Initializes and coordinates all video editor modules
 */

import { MediaManager } from './modules/mediaManager.js';
import { Timeline } from './modules/timeline.js';
import { PreviewRenderer } from './modules/previewRenderer.js';
import { ProjectManager } from './modules/projectManager.js';
import { UI } from './modules/ui.js';
import { EffectsProcessor } from './modules/effectsProcessor.js';
import { AudioProcessor } from './modules/audioProcessor.js';
import { ExportManager } from './modules/exportManager.js';
import { WebGPURenderer } from './modules/webgpuRenderer.js';

class VideoEditor {
    constructor() {
        this.isInitialized = false;
        this.modules = {};
        this.currentProject = null;
        this.playbackState = {
            isPlaying: false,
            currentTime: 0,
            duration: 0,
            playbackRate: 1
        };
        
        this.initializeApp();
    }

    async initializeApp() {
        try {
            console.log('🎬 Initializing CapCut Clone Video Editor...');
            
            // Show loading screen
            this.showLoadingScreen();
            
            // Check browser compatibility
            if (!this.checkBrowserSupport()) {
                throw new Error('Browser does not support required features');
            }
            
            // Initialize WebGPU renderer first
            this.modules.webgpuRenderer = new WebGPURenderer();
            await this.modules.webgpuRenderer.initialize();
            console.log('✅ WebGPU renderer initialized');
            
            // Initialize core modules
            this.modules.projectManager = new ProjectManager();
            this.modules.mediaManager = new MediaManager();
            this.modules.timeline = new Timeline();
            this.modules.previewRenderer = new PreviewRenderer(this.modules.webgpuRenderer);
            this.modules.ui = new UI();
            this.modules.effectsProcessor = new EffectsProcessor(this.modules.webgpuRenderer);
            this.modules.audioProcessor = new AudioProcessor();
            this.modules.exportManager = new ExportManager();
            
            console.log('✅ All modules initialized');
            
            // Set up module cross-references and event listeners
            this.setupModuleInteractions();
            
            // Initialize UI event handlers
            this.setupEventHandlers();
            
            // Load default project or last project
            await this.loadInitialProject();
            
            this.isInitialized = true;
            this.hideLoadingScreen();
            
            console.log('🎉 Video Editor initialization complete!');
            
        } catch (error) {
            console.error('❌ Failed to initialize video editor:', error);
            this.showErrorMessage('Failed to initialize video editor: ' + error.message);
        }
    }

    checkBrowserSupport() {
        const requiredFeatures = {
            'WebGPU': 'gpu' in navigator,
            'WebCodecs': 'VideoEncoder' in window && 'VideoDecoder' in window,
            'Web Workers': 'Worker' in window,
            'IndexedDB': 'indexedDB' in window,
            'File API': 'FileReader' in window,
            'Web Audio API': 'AudioContext' in window || 'webkitAudioContext' in window
        };

        const unsupportedFeatures = Object.entries(requiredFeatures)
            .filter(([name, supported]) => !supported)
            .map(([name]) => name);

        if (unsupportedFeatures.length > 0) {
            console.error('❌ Unsupported browser features:', unsupportedFeatures);
            this.showErrorMessage(
                `Your browser doesn't support the following required features: ${unsupportedFeatures.join(', ')}. 
                Please use a modern browser like Chrome 113+ or Edge 113+.`
            );
            return false;
        }

        return true;
    }

    setupModuleInteractions() {
        // Media Manager -> Timeline
        this.modules.mediaManager.addEventListener('mediaAdded', (event) => {
            console.log('Media added:', event.detail);
            this.modules.ui.showNotification(`Added: ${event.detail.mediaItem.name}`, 'success');
        });

        this.modules.mediaManager.addEventListener('addToTimeline', (event) => {
            // Automatically add media to appropriate timeline track
            const mediaItem = event.detail.mediaItem;
            const trackType = mediaItem.type === 'image' ? 'video' : mediaItem.type;
            const tracks = this.modules.timeline.getTracksByType(trackType);
            
            if (tracks.length > 0) {
                this.modules.timeline.addClip(mediaItem, tracks[0].id);
                this.modules.ui.showNotification(`Added ${mediaItem.name} to timeline`, 'success');
            }
        });

        // Timeline -> Preview Renderer
        this.modules.timeline.addEventListener('timelineChanged', (event) => {
            this.modules.previewRenderer.updateTimeline(this.modules.timeline);
            this.updatePlaybackState();
        });

        this.modules.timeline.addEventListener('clipSelected', (event) => {
            this.modules.ui.updatePropertiesPanel(event.detail);
        });

        this.modules.timeline.addEventListener('playheadMoved', (event) => {
            this.seekTo(event.detail.time);
        });

        // Preview Renderer -> UI
        this.modules.previewRenderer.addEventListener('frameRendered', (event) => {
            this.updateTimeDisplay(event.detail.currentTime);
        });

        this.modules.previewRenderer.addEventListener('timeChanged', (event) => {
            this.modules.timeline.setPlayhead(event.detail.time);
        });

        // UI -> Various Modules
        this.modules.ui.addEventListener('clipPropertyChanged', (event) => {
            // Trigger re-render when clip properties change
            this.modules.previewRenderer.renderFrame();
        });

        this.modules.ui.addEventListener('clipEffectChanged', (event) => {
            // Apply effects through effects processor
            this.modules.previewRenderer.renderFrame();
        });

        this.modules.ui.addEventListener('exportStarted', (event) => {
            this.startExport(event.detail);
        });

        this.modules.ui.addEventListener('filesDropped', (event) => {
            this.handleFilesDrop(event.detail.files);
        });

        // Project Manager events
        this.modules.projectManager.addEventListener('projectLoaded', (event) => {
            this.loadProject(event.detail.project);
        });

        this.modules.projectManager.addEventListener('projectSaved', () => {
            this.modules.ui.showNotification('Project saved successfully!', 'success');
        });

        // Export Manager events
        this.modules.exportManager.addEventListener('exportProgress', (event) => {
            this.modules.ui.updateExportProgress(event.detail.progress);
        });

        this.modules.exportManager.addEventListener('exportComplete', (event) => {
            this.modules.ui.showExportComplete(event.detail.blob);
        });

        this.modules.exportManager.addEventListener('exportError', (event) => {
            this.modules.ui.showNotification('Export failed: ' + event.detail.error.message, 'error');
        });

        // Audio Processor events
        this.modules.audioProcessor.addEventListener('trackPlaybackStarted', (event) => {
            console.log('Audio track started:', event.detail.trackId);
        });

        // Effects Processor events
        this.modules.effectsProcessor.addEventListener('effectApplied', (event) => {
            console.log('Effect applied:', event.detail);
        });
    }

    setupEventHandlers() {
        // Toolbar controls
        document.getElementById('new-project').addEventListener('click', () => {
            this.newProject();
        });

        document.getElementById('open-project').addEventListener('click', () => {
            this.openProject();
        });

        document.getElementById('save-project').addEventListener('click', () => {
            this.saveProject();
        });

        document.getElementById('export-project').addEventListener('click', () => {
            this.showExportDialog();
        });

        // Playback controls
        document.getElementById('play-pause').addEventListener('click', () => {
            this.togglePlayback();
        });

        document.getElementById('undo').addEventListener('click', () => {
            this.undo();
        });

        document.getElementById('redo').addEventListener('click', () => {
            this.redo();
        });

        // Media import
        document.getElementById('import-media').addEventListener('click', () => {
            this.importMedia();
        });

        // File input change
        document.getElementById('file-input').addEventListener('change', (event) => {
            this.handleFileInput(event);
        });

        // Timeline zoom
        document.getElementById('timeline-zoom').addEventListener('input', (event) => {
            this.modules.timeline.setZoom(parseFloat(event.target.value));
        });

        // Zoom buttons
        document.getElementById('zoom-in').addEventListener('click', () => {
            this.modules.timeline.zoomIn();
        });

        document.getElementById('zoom-out').addEventListener('click', () => {
            this.modules.timeline.zoomOut();
        });

        // Preview quality
        document.getElementById('preview-quality').addEventListener('change', (event) => {
            this.modules.previewRenderer.setQuality(parseFloat(event.target.value));
        });

        // Keyboard shortcuts
        document.addEventListener('keydown', (event) => {
            this.handleKeyboardShortcut(event);
        });

        // Window resize
        window.addEventListener('resize', () => {
            this.handleResize();
        });

        // Prevent default drag behavior
        document.addEventListener('dragover', (event) => {
            event.preventDefault();
        });

        document.addEventListener('drop', (event) => {
            event.preventDefault();
            this.handleFileDrop(event);
        });
    }

    async loadInitialProject() {
        try {
            const lastProject = await this.modules.projectManager.getLastProject();
            if (lastProject) {
                await this.loadProject(lastProject);
            } else {
                this.newProject();
            }
        } catch (error) {
            console.warn('Could not load last project:', error);
            this.newProject();
        }
    }

    newProject() {
        this.currentProject = this.modules.projectManager.createNewProject();
        this.modules.timeline.clear();
        this.modules.mediaManager.clear();
        this.modules.previewRenderer.clear();
        this.resetPlaybackState();
        this.modules.ui.showNotification('New project created');
    }

    async openProject() {
        try {
            const project = await this.modules.projectManager.openProject();
            if (project) {
                await this.loadProject(project);
                this.modules.ui.showNotification('Project loaded successfully');
            }
        } catch (error) {
            console.error('Failed to open project:', error);
            this.modules.ui.showNotification('Failed to open project', 'error');
        }
    }

    async saveProject() {
        if (!this.currentProject) {
            this.modules.ui.showNotification('No project to save', 'warning');
            return;
        }

        try {
            // Gather current state from all modules
            const projectData = {
                ...this.currentProject,
                timeline: this.modules.timeline.serialize(),
                media: this.modules.mediaManager.serialize(),
                lastModified: Date.now()
            };

            await this.modules.projectManager.saveProject(projectData);
        } catch (error) {
            console.error('Failed to save project:', error);
            this.modules.ui.showNotification('Failed to save project', 'error');
        }
    }

    async loadProject(project) {
        try {
            this.currentProject = project;
            await this.modules.mediaManager.deserialize(project.media || {});
            await this.modules.timeline.deserialize(project.timeline || {});
            this.resetPlaybackState();
        } catch (error) {
            console.error('Failed to load project:', error);
            throw error;
        }
    }

    importMedia() {
        document.getElementById('file-input').click();
    }

    async handleFileInput(event) {
        const files = Array.from(event.target.files);
        if (files.length === 0) return;

        try {
            for (const file of files) {
                await this.modules.mediaManager.addMedia(file);
            }
            this.modules.ui.showNotification(`Imported ${files.length} file(s)`);
        } catch (error) {
            console.error('Failed to import media:', error);
            this.modules.ui.showNotification('Failed to import media', 'error');
        }

        // Clear input
        event.target.value = '';
    }

    async handleFileDrop(event) {
        const files = Array.from(event.dataTransfer.files);
        if (files.length === 0) return;

        // Filter for supported file types
        const supportedTypes = ['video/', 'audio/', 'image/'];
        const validFiles = files.filter(file => 
            supportedTypes.some(type => file.type.startsWith(type))
        );

        if (validFiles.length === 0) {
            this.modules.ui.showNotification('No supported files found', 'warning');
            return;
        }

        try {
            for (const file of validFiles) {
                await this.modules.mediaManager.addMedia(file);
            }
            this.modules.ui.showNotification(`Imported ${validFiles.length} file(s)`);
        } catch (error) {
            console.error('Failed to import dropped files:', error);
            this.modules.ui.showNotification('Failed to import files', 'error');
        }
    }

    togglePlayback() {
        if (this.playbackState.isPlaying) {
            this.pause();
        } else {
            this.play();
        }
    }

    play() {
        // Allow play even without timeline content to test UI and audio
        if (!this.modules.timeline.hasContent()) {
            this.modules.ui.showNotification('No content on timeline', 'warning');
        }

        this.playbackState.isPlaying = true;
        this.modules.previewRenderer.play();
        this.updatePlayButton();
    }

    pause() {
        this.playbackState.isPlaying = false;
        this.modules.previewRenderer.pause();
        this.updatePlayButton();
    }

    stop() {
        this.pause();
        this.playbackState.currentTime = 0;
        this.modules.previewRenderer.seekTo(0);
        this.updateTimeDisplay(0);
    }

    seekTo(time) {
        this.playbackState.currentTime = time;
        this.modules.previewRenderer.seekTo(time);
        this.updateTimeDisplay(time);
    }

    undo() {
        // TODO: Implement undo functionality
        console.log('Undo requested');
    }

    redo() {
        // TODO: Implement redo functionality
        console.log('Redo requested');
    }

    showExportDialog() {
        this.modules.ui.showExportModal();
    }

    async startExport(exportSettings) {
        try {
            this.modules.ui.showNotification('Starting export...', 'info');
            const timeline = this.modules.timeline;
            await this.modules.exportManager.startExport(timeline, exportSettings);
        } catch (error) {
            console.error('Export failed:', error);
            this.modules.ui.showNotification('Export failed: ' + error.message, 'error');
        }
    }

    async handleFilesDrop(files) {
        try {
            for (const file of files) {
                await this.modules.mediaManager.addMedia(file);
            }
        } catch (error) {
            console.error('Failed to handle dropped files:', error);
            this.modules.ui.showNotification('Failed to import files', 'error');
        }
    }

    updatePlayButton() {
        const playBtn = document.getElementById('play-pause');
        playBtn.textContent = this.playbackState.isPlaying ? '⏸' : '▶';
    }

    updateTimeDisplay(currentTime) {
        const timecode = this.formatTimecode(currentTime);
        document.getElementById('timecode').textContent = timecode;
    }

    updatePlaybackState() {
        const timelineData = this.modules.timeline.getPlaybackInfo();
        this.playbackState.duration = timelineData.duration;
        this.playbackState.currentTime = Math.min(
            this.playbackState.currentTime, 
            timelineData.duration
        );
    }

    resetPlaybackState() {
        this.playbackState = {
            isPlaying: false,
            currentTime: 0,
            duration: 0,
            playbackRate: 1
        };
        this.updatePlayButton();
        this.updateTimeDisplay(0);
    }

    formatTimecode(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }

    handleKeyboardShortcut(event) {
        // Prevent shortcuts when typing in inputs
        if (event.target.matches('input, textarea, select')) {
            return;
        }

        const { key, ctrlKey, metaKey, shiftKey } = event;
        const cmdKey = ctrlKey || metaKey;

        switch (key) {
            case ' ':
                event.preventDefault();
                this.togglePlayback();
                break;
            case 'n':
                if (cmdKey) {
                    event.preventDefault();
                    this.newProject();
                }
                break;
            case 'o':
                if (cmdKey) {
                    event.preventDefault();
                    this.openProject();
                }
                break;
            case 's':
                if (cmdKey) {
                    event.preventDefault();
                    this.saveProject();
                }
                break;
            case 'z':
                if (cmdKey && !shiftKey) {
                    event.preventDefault();
                    this.undo();
                } else if (cmdKey && shiftKey) {
                    event.preventDefault();
                    this.redo();
                }
                break;
            case 'i':
                if (cmdKey) {
                    event.preventDefault();
                    this.importMedia();
                }
                break;
        }
    }

    handleResize() {
        // Notify modules about resize
        try { this.modules.previewRenderer.handleResize(); } catch (_) {}
        try { this.modules.timeline.handleResize(); } catch (_) {}
    }

    showLoadingScreen() {
        const loadingScreen = document.getElementById('loading-screen');
        loadingScreen.classList.remove('hidden');
    }

    hideLoadingScreen() {
        const loadingScreen = document.getElementById('loading-screen');
        loadingScreen.classList.add('hidden');
    }

    showErrorMessage(message) {
        // Create error overlay
        const errorDiv = document.createElement('div');
        errorDiv.className = 'error-overlay';
        errorDiv.innerHTML = `
            <div class="error-content">
                <h2>Error</h2>
                <p>${message}</p>
                <button onclick="location.reload()">Reload Page</button>
            </div>
        `;
        document.body.appendChild(errorDiv);
    }
}

// Initialize the video editor when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    window.videoEditor = new VideoEditor();
});

// Add error overlay styles
const errorStyles = document.createElement('style');
errorStyles.textContent = `
.error-overlay {
    position: fixed;
    top: 0;
    left: 0;
    width: 100%;
    height: 100%;
    background-color: rgba(0, 0, 0, 0.9);
    display: flex;
    align-items: center;
    justify-content: center;
    z-index: 10000;
    color: white;
}

.error-content {
    text-align: center;
    padding: 2rem;
    background-color: var(--bg-secondary, #2d2d2d);
    border-radius: 8px;
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.5);
}

.error-content h2 {
    color: var(--error-color, #f44336);
    margin-bottom: 1rem;
}

.error-content button {
    margin-top: 1rem;
    padding: 0.5rem 1rem;
    background-color: var(--accent-primary, #007acc);
    color: white;
    border: none;
    border-radius: 4px;
    cursor: pointer;
}
`;
document.head.appendChild(errorStyles);
