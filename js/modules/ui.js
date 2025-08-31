/**
 * UI Module
 * Handles user interface interactions and property panel management
 */

export class UI extends EventTarget {
    constructor() {
        super();
        this.currentClip = null;
        this.notifications = [];
        this.modals = new Map();
        
        this.initializeUI();
        this.setupEventListeners();
    }

    initializeUI() {
        // Initialize tabs
        this.initializeTabs();
        
        // Initialize property controls
        this.initializePropertyControls();
        
        // Initialize modal functionality
        this.initializeModals();
        
        // Set up drag and drop for media library
        this.setupMediaLibraryDragDrop();
        
        console.log('✅ UI module initialized');
    }

    initializeTabs() {
        // Media library tabs
        const mediaTabs = document.querySelectorAll('.media-tabs .tab-btn');
        mediaTabs.forEach(tab => {
            tab.addEventListener('click', (event) => {
                this.switchTab(event.target, 'media');
            });
        });
        
        // Properties tabs
        const propertyTabs = document.querySelectorAll('.properties-tabs .tab-btn');
        propertyTabs.forEach(tab => {
            tab.addEventListener('click', (event) => {
                this.switchTab(event.target, 'properties');
            });
        });
    }

    switchTab(clickedTab, tabGroup) {
        const tabContainer = clickedTab.closest(`.${tabGroup}-tabs`);
        const contentContainer = tabContainer.nextElementSibling;
        
        // Remove active class from all tabs and content
        tabContainer.querySelectorAll('.tab-btn').forEach(tab => {
            tab.classList.remove('active');
        });
        
        if (tabGroup === 'properties') {
            contentContainer.querySelectorAll('.property-group').forEach(group => {
                group.classList.remove('active');
            });
        }
        
        // Add active class to clicked tab
        clickedTab.classList.add('active');
        
        // Show corresponding content
        const tabName = clickedTab.dataset.tab;
        if (tabGroup === 'properties') {
            const targetGroup = contentContainer.querySelector(`[data-group="${tabName}"]`);
            if (targetGroup) {
                targetGroup.classList.add('active');
            }
        }
        
        // Dispatch tab change event
        this.dispatchEvent(new CustomEvent('tabChanged', {
            detail: { tabGroup, tabName }
        }));
    }

    initializePropertyControls() {
        // Transform controls
        this.setupRangeInputs();
        
        // Effect buttons
        const effectButtons = document.querySelectorAll('.effect-btn');
        effectButtons.forEach(button => {
            button.addEventListener('click', (event) => {
                this.toggleEffect(event.target.dataset.effect);
            });
        });
        
        // Color adjustment controls
        this.setupColorControls();
        
        // Audio controls
        this.setupAudioControls();
    }

    setupRangeInputs() {
        const rangeInputs = document.querySelectorAll('input[type="range"]');
        rangeInputs.forEach(input => {
            const valueDisplay = document.getElementById(input.id + '-value');
            
            // Update display on input
            input.addEventListener('input', (event) => {
                this.updateValueDisplay(input, valueDisplay);
                this.updateClipProperty(input.id, parseFloat(input.value));
            });
            
            // Initialize display
            this.updateValueDisplay(input, valueDisplay);
        });
        
        // Number inputs
        const numberInputs = document.querySelectorAll('input[type="number"]');
        numberInputs.forEach(input => {
            input.addEventListener('input', (event) => {
                this.updateClipProperty(input.id.replace('-', ''), parseFloat(input.value));
            });
        });
    }

    updateValueDisplay(input, valueDisplay) {
        if (!valueDisplay) return;
        
        const value = parseFloat(input.value);
        
        switch (input.id) {
            case 'scale':
                valueDisplay.textContent = Math.round(value * 100) + '%';
                break;
            case 'rotation':
                valueDisplay.textContent = value + '°';
                break;
            case 'opacity':
                valueDisplay.textContent = Math.round(value * 100) + '%';
                break;
            case 'brightness':
            case 'contrast':
            case 'saturation':
                valueDisplay.textContent = Math.round(value * 100) + '%';
                break;
            case 'hue':
                valueDisplay.textContent = value + '°';
                break;
            case 'volume':
                valueDisplay.textContent = Math.round(value * 100) + '%';
                break;
            case 'pan':
                if (value < -0.1) {
                    valueDisplay.textContent = 'Left ' + Math.round(Math.abs(value) * 100) + '%';
                } else if (value > 0.1) {
                    valueDisplay.textContent = 'Right ' + Math.round(value * 100) + '%';
                } else {
                    valueDisplay.textContent = 'Center';
                }
                break;
            default:
                valueDisplay.textContent = value.toFixed(2);
        }
    }

    setupColorControls() {
        const colorInputs = ['brightness', 'contrast', 'saturation', 'hue'];
        colorInputs.forEach(inputId => {
            const input = document.getElementById(inputId);
            if (input) {
                input.addEventListener('input', () => {
                    this.updateColorProperty(inputId, parseFloat(input.value));
                });
            }
        });
    }

    setupAudioControls() {
        const volumeInput = document.getElementById('volume');
        const panInput = document.getElementById('pan');
        
        if (volumeInput) {
            volumeInput.addEventListener('input', () => {
                this.updateAudioProperty('volume', parseFloat(volumeInput.value));
            });
        }
        
        if (panInput) {
            panInput.addEventListener('input', () => {
                this.updateAudioProperty('pan', parseFloat(panInput.value));
            });
        }
    }

    updateClipProperty(property, value) {
        if (!this.currentClip) return;
        
        // Update clip properties based on the input
        switch (property) {
            case 'pos-x':
                this.currentClip.properties.position = this.currentClip.properties.position || {};
                this.currentClip.properties.position.x = value;
                break;
            case 'pos-y':
                this.currentClip.properties.position = this.currentClip.properties.position || {};
                this.currentClip.properties.position.y = value;
                break;
            case 'scale':
                this.currentClip.properties.scale = { x: value, y: value };
                break;
            case 'rotation':
                this.currentClip.properties.rotation = value;
                break;
            case 'opacity':
                this.currentClip.properties.opacity = value;
                break;
        }
        
        // Notify other modules about the change
        this.dispatchEvent(new CustomEvent('clipPropertyChanged', {
            detail: { clipId: this.currentClip.id, property, value }
        }));
    }

    updateColorProperty(property, value) {
        if (!this.currentClip) return;
        
        this.currentClip.properties.effects = this.currentClip.properties.effects || [];
        
        // Find existing effect or create new one
        let effect = this.currentClip.properties.effects.find(e => e.type === property);
        if (!effect) {
            effect = { type: property, value: 0 };
            this.currentClip.properties.effects.push(effect);
        }
        
        effect.value = value;
        
        this.dispatchEvent(new CustomEvent('clipEffectChanged', {
            detail: { clipId: this.currentClip.id, effectType: property, value }
        }));
    }

    updateAudioProperty(property, value) {
        if (!this.currentClip) return;
        
        this.currentClip.properties[property] = value;
        
        this.dispatchEvent(new CustomEvent('clipAudioChanged', {
            detail: { clipId: this.currentClip.id, property, value }
        }));
    }

    toggleEffect(effectType) {
        if (!this.currentClip) {
            this.showNotification('No clip selected', 'warning');
            return;
        }
        
        this.currentClip.properties.effects = this.currentClip.properties.effects || [];
        
        // Check if effect is already applied
        const existingEffectIndex = this.currentClip.properties.effects.findIndex(e => e.type === effectType);
        const effectButton = document.querySelector(`[data-effect="${effectType}"]`);
        
        if (existingEffectIndex >= 0) {
            // Remove effect
            this.currentClip.properties.effects.splice(existingEffectIndex, 1);
            effectButton?.classList.remove('active');
        } else {
            // Add effect with default parameters
            const effectConfig = this.getEffectConfig(effectType);
            this.currentClip.properties.effects.push(effectConfig);
            effectButton?.classList.add('active');
        }
        
        this.dispatchEvent(new CustomEvent('clipEffectToggled', {
            detail: { clipId: this.currentClip.id, effectType, enabled: existingEffectIndex < 0 }
        }));
    }

    getEffectConfig(effectType) {
        const configs = {
            'blur': { type: 'blur', value: 0.5 },
            'sharpen': { type: 'sharpen', value: 0.5 },
            'vintage': { 
                type: 'vintage', 
                value: 1,
                params: { sepia: 0.8, brightness: -0.1, contrast: 0.2 }
            },
            'black-white': { type: 'grayscale', value: 1 }
        };
        
        return configs[effectType] || { type: effectType, value: 1 };
    }

    updatePropertiesPanel(clipData) {
        this.currentClip = clipData.clip;
        
        if (!this.currentClip) {
            this.clearPropertiesPanel();
            return;
        }
        
        // Update transform properties
        this.updateTransformInputs();
        
        // Update color properties
        this.updateColorInputs();
        
        // Update audio properties
        this.updateAudioInputs();
        
        // Update effect buttons
        this.updateEffectButtons();
    }

    updateTransformInputs() {
        const props = this.currentClip.properties || {};
        
        // Position
        const posX = document.getElementById('pos-x');
        const posY = document.getElementById('pos-y');
        if (posX) posX.value = props.position?.x || 0;
        if (posY) posY.value = props.position?.y || 0;
        
        // Scale
        const scale = document.getElementById('scale');
        if (scale) {
            scale.value = props.scale?.x || 1;
            this.updateValueDisplay(scale, document.getElementById('scale-value'));
        }
        
        // Rotation
        const rotation = document.getElementById('rotation');
        if (rotation) {
            rotation.value = props.rotation || 0;
            this.updateValueDisplay(rotation, document.getElementById('rotation-value'));
        }
        
        // Opacity
        const opacity = document.getElementById('opacity');
        if (opacity) {
            opacity.value = props.opacity || 1;
            this.updateValueDisplay(opacity, document.getElementById('opacity-value'));
        }
    }

    updateColorInputs() {
        const effects = this.currentClip.properties?.effects || [];
        
        const colorProperties = ['brightness', 'contrast', 'saturation', 'hue'];
        colorProperties.forEach(prop => {
            const input = document.getElementById(prop);
            if (input) {
                const effect = effects.find(e => e.type === prop);
                input.value = effect ? effect.value : 0;
                this.updateValueDisplay(input, document.getElementById(prop + '-value'));
            }
        });
    }

    updateAudioInputs() {
        const props = this.currentClip.properties || {};
        
        const volume = document.getElementById('volume');
        if (volume) {
            volume.value = props.volume || 1;
            this.updateValueDisplay(volume, document.getElementById('volume-value'));
        }
        
        const pan = document.getElementById('pan');
        if (pan) {
            pan.value = props.pan || 0;
            this.updateValueDisplay(pan, document.getElementById('pan-value'));
        }
    }

    updateEffectButtons() {
        const effects = this.currentClip.properties?.effects || [];
        const effectTypes = effects.map(e => e.type);
        
        const effectButtons = document.querySelectorAll('.effect-btn');
        effectButtons.forEach(button => {
            const effectType = button.dataset.effect;
            if (effectTypes.includes(effectType)) {
                button.classList.add('active');
            } else {
                button.classList.remove('active');
            }
        });
    }

    clearPropertiesPanel() {
        // Reset all inputs to default values
        const rangeInputs = document.querySelectorAll('.property-item input[type="range"]');
        rangeInputs.forEach(input => {
            input.value = input.defaultValue || (input.id === 'scale' || input.id === 'opacity' || input.id === 'volume' ? 1 : 0);
            const valueDisplay = document.getElementById(input.id + '-value');
            this.updateValueDisplay(input, valueDisplay);
        });
        
        const numberInputs = document.querySelectorAll('.property-item input[type="number"]');
        numberInputs.forEach(input => {
            input.value = 0;
        });
        
        // Deactivate all effect buttons
        const effectButtons = document.querySelectorAll('.effect-btn');
        effectButtons.forEach(button => {
            button.classList.remove('active');
        });
        
        this.currentClip = null;
    }

    initializeModals() {
        // Export modal
        const exportModal = document.getElementById('export-modal');
        this.modals.set('export', exportModal);
        
        // Modal close buttons
        document.querySelectorAll('.modal-close').forEach(closeBtn => {
            closeBtn.addEventListener('click', (event) => {
                const modal = event.target.closest('.modal');
                this.hideModal(modal);
            });
        });
        
        // Close on background click
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (event) => {
                if (event.target === modal) {
                    this.hideModal(modal);
                }
            });
        });
        
        // Export button
        document.getElementById('start-export')?.addEventListener('click', () => {
            this.startExport();
        });
        
        document.getElementById('cancel-export')?.addEventListener('click', () => {
            this.hideModal(this.modals.get('export'));
        });
    }

    showModal(modalId) {
        const modal = this.modals.get(modalId);
        if (modal) {
            modal.classList.add('show');
            document.body.style.overflow = 'hidden';
        }
    }

    hideModal(modal) {
        if (modal) {
            modal.classList.remove('show');
            document.body.style.overflow = '';
        }
    }

    showExportModal() {
        this.showModal('export');
    }

    startExport() {
        const format = document.getElementById('export-format')?.value || 'mp4';
        const quality = document.getElementById('export-quality')?.value || 'high';
        const framerate = parseInt(document.getElementById('export-framerate')?.value || '30');
        
        const exportSettings = {
            format,
            quality,
            framerate
        };
        
        // Show progress section
        const progressSection = document.getElementById('export-progress');
        if (progressSection) {
            progressSection.style.display = 'block';
        }
        
        // Hide export button
        const exportButton = document.getElementById('start-export');
        if (exportButton) {
            exportButton.disabled = true;
            exportButton.textContent = 'Exporting...';
        }
        
        // Dispatch export event
        this.dispatchEvent(new CustomEvent('exportStarted', {
            detail: exportSettings
        }));
    }

    updateExportProgress(progress) {
        const progressFill = document.getElementById('progress-fill');
        const progressText = document.getElementById('progress-text');
        
        if (progressFill) {
            progressFill.style.width = `${progress}%`;
        }
        
        if (progressText) {
            progressText.textContent = `${Math.round(progress)}%`;
        }
    }

    showExportComplete(blob) {
        // Hide progress
        const progressSection = document.getElementById('export-progress');
        if (progressSection) {
            progressSection.style.display = 'none';
        }
        
        // Reset export button
        const exportButton = document.getElementById('start-export');
        if (exportButton) {
            exportButton.disabled = false;
            exportButton.textContent = 'Export';
        }
        
        // Create download link
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `video_${Date.now()}.mp4`;
        link.click();
        URL.revokeObjectURL(url);
        
        this.hideModal(this.modals.get('export'));
        this.showNotification('Video exported successfully!', 'success');
    }

    setupMediaLibraryDragDrop() {
        const mediaGrid = document.getElementById('media-grid');
        if (!mediaGrid) return;
        
        mediaGrid.addEventListener('dragover', (event) => {
            event.preventDefault();
            mediaGrid.classList.add('drag-over');
        });
        
        mediaGrid.addEventListener('dragleave', (event) => {
            if (!mediaGrid.contains(event.relatedTarget)) {
                mediaGrid.classList.remove('drag-over');
            }
        });
        
        mediaGrid.addEventListener('drop', (event) => {
            event.preventDefault();
            mediaGrid.classList.remove('drag-over');
            
            const files = Array.from(event.dataTransfer.files);
            if (files.length > 0) {
                this.dispatchEvent(new CustomEvent('filesDropped', {
                    detail: { files }
                }));
            }
        });
    }

    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;
        notification.innerHTML = `
            <div class="notification-content">
                <span class="notification-message">${message}</span>
                <button class="notification-close">&times;</button>
            </div>
        `;
        
        // Add to page
        document.body.appendChild(notification);
        
        // Show notification
        requestAnimationFrame(() => {
            notification.classList.add('show');
        });
        
        // Auto hide after 3 seconds
        const autoHideTimeout = setTimeout(() => {
            this.hideNotification(notification);
        }, 3000);
        
        // Manual close
        notification.querySelector('.notification-close').addEventListener('click', () => {
            clearTimeout(autoHideTimeout);
            this.hideNotification(notification);
        });
        
        this.notifications.push({ element: notification, timeout: autoHideTimeout });
    }

    hideNotification(notification) {
        notification.classList.remove('show');
        notification.classList.add('hiding');
        
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
        
        // Remove from tracking array
        this.notifications = this.notifications.filter(n => n.element !== notification);
    }

    clearAllNotifications() {
        this.notifications.forEach(({ element, timeout }) => {
            clearTimeout(timeout);
            this.hideNotification(element);
        });
    }

    setupEventListeners() {
        // Listen for window resize to adjust responsive elements
        window.addEventListener('resize', () => {
            this.handleResize();
        });
        
        // Listen for escape key to close modals
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') {
                // Close topmost modal
                const visibleModal = document.querySelector('.modal.show');
                if (visibleModal) {
                    this.hideModal(visibleModal);
                }
            }
        });
    }

    handleResize() {
        // Handle responsive behavior
        const mediaLibrary = document.querySelector('.media-library');
        const propertiesPanel = document.querySelector('.properties-panel');
        
        if (window.innerWidth <= 768) {
            // Mobile layout
            if (mediaLibrary) mediaLibrary.classList.add('mobile');
            if (propertiesPanel) propertiesPanel.classList.add('mobile');
        } else {
            // Desktop layout
            if (mediaLibrary) mediaLibrary.classList.remove('mobile');
            if (propertiesPanel) propertiesPanel.classList.remove('mobile');
        }
    }

    // Utility methods for other modules
    updateTimeDisplay(time) {
        // This method can be called from other modules to update time displays
        const timeElements = document.querySelectorAll('.time-display');
        timeElements.forEach(element => {
            element.textContent = this.formatTime(time);
        });
    }

    formatTime(seconds) {
        const hours = Math.floor(seconds / 3600);
        const minutes = Math.floor((seconds % 3600) / 60);
        const secs = Math.floor(seconds % 60);
        
        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
        } else {
            return `${minutes}:${secs.toString().padStart(2, '0')}`;
        }
    }

    destroy() {
        this.clearAllNotifications();
        
        // Clean up event listeners
        this.removeAllListeners();
    }
}

// Add notification styles
const notificationStyles = document.createElement('style');
notificationStyles.textContent = `
.notification {
    position: fixed;
    top: 70px;
    right: 20px;
    max-width: 350px;
    background-color: var(--bg-secondary);
    border-radius: var(--border-radius);
    box-shadow: var(--shadow-lg);
    z-index: 1000;
    transform: translateX(100%);
    transition: transform 0.3s ease-in-out;
}

.notification.show {
    transform: translateX(0);
}

.notification.hiding {
    transform: translateX(100%);
}

.notification-content {
    padding: var(--spacing-md);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: var(--spacing-sm);
}

.notification-message {
    color: var(--text-primary);
    font-size: var(--font-size-sm);
    flex: 1;
}

.notification-close {
    background: none;
    border: none;
    color: var(--text-muted);
    cursor: pointer;
    font-size: var(--font-size-lg);
    padding: 0;
    width: 20px;
    height: 20px;
    display: flex;
    align-items: center;
    justify-content: center;
    border-radius: var(--border-radius);
    transition: all 0.2s ease;
}

.notification-close:hover {
    background-color: var(--bg-hover);
    color: var(--text-primary);
}

.notification-info {
    border-left: 4px solid var(--accent-primary);
}

.notification-success {
    border-left: 4px solid var(--success-color);
}

.notification-warning {
    border-left: 4px solid var(--warning-color);
}

.notification-error {
    border-left: 4px solid var(--error-color);
}
`;
document.head.appendChild(notificationStyles);
