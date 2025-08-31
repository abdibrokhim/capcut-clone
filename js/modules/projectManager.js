/**
 * Project Manager Module
 * Handles project save/load functionality using IndexedDB and File System Access API
 */

export class ProjectManager extends EventTarget {
    constructor() {
        super();
        this.dbName = 'CapCutCloneProjects';
        this.dbVersion = 1;
        this.db = null;
        this.currentProject = null;
        this.hasFileSystemAccess = 'showOpenFilePicker' in window;
        
        this.initializeDatabase();
    }

    async initializeDatabase() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.dbVersion);
            
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
                this.db = request.result;
                console.log('✅ Project database initialized');
                resolve();
            };
            
            request.onupgradeneeded = (event) => {
                const db = event.target.result;
                
                // Projects store
                if (!db.objectStoreNames.contains('projects')) {
                    const projectStore = db.createObjectStore('projects', { keyPath: 'id' });
                    projectStore.createIndex('name', 'name');
                    projectStore.createIndex('lastModified', 'lastModified');
                    projectStore.createIndex('created', 'created');
                }
                
                // Settings store
                if (!db.objectStoreNames.contains('settings')) {
                    db.createObjectStore('settings', { keyPath: 'key' });
                }
                
                // Recent projects store
                if (!db.objectStoreNames.contains('recentProjects')) {
                    const recentStore = db.createObjectStore('recentProjects', { keyPath: 'projectId' });
                    recentStore.createIndex('lastOpened', 'lastOpened');
                }
            };
        });
    }

    createNewProject(name = null) {
        const projectId = this.generateProjectId();
        const timestamp = Date.now();
        
        const project = {
            id: projectId,
            name: name || `Untitled Project ${new Date().toLocaleDateString()}`,
            created: timestamp,
            lastModified: timestamp,
            version: '1.0',
            settings: {
                resolution: { width: 1920, height: 1080 },
                framerate: 30,
                audioSampleRate: 48000,
                audioChannels: 2
            },
            timeline: {
                tracks: {},
                clips: {},
                duration: 0,
                zoom: 1
            },
            media: {},
            metadata: {
                author: '',
                description: '',
                tags: []
            }
        };
        
        this.currentProject = project;
        
        this.dispatchEvent(new CustomEvent('projectCreated', {
            detail: { project }
        }));
        
        return project;
    }

    async saveProject(projectData = null) {
        if (!projectData && !this.currentProject) {
            throw new Error('No project data to save');
        }
        
        const project = projectData || this.currentProject;
        project.lastModified = Date.now();
        
        try {
            // Save to IndexedDB
            await this.saveToDatabase(project);
            
            // Update current project reference
            this.currentProject = project;
            
            // Update recent projects
            await this.updateRecentProjects(project.id);
            
            this.dispatchEvent(new CustomEvent('projectSaved', {
                detail: { project }
            }));
            
            console.log('✅ Project saved:', project.name);
            
        } catch (error) {
            console.error('❌ Failed to save project:', error);
            throw error;
        }
    }

    async saveToDatabase(project) {
        if (!this.db) {
            throw new Error('Database not initialized');
        }
        
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['projects'], 'readwrite');
            const store = transaction.objectStore('projects');
            
            const request = store.put(project);
            
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    }

    async loadProject(projectId) {
        try {
            let project = null;
            
            if (typeof projectId === 'string') {
                // Load from database by ID
                project = await this.loadFromDatabase(projectId);
            } else if (projectId instanceof File) {
                // Load from file
                project = await this.loadFromFile(projectId);
            } else if (typeof projectId === 'object') {
                // Already a project object
                project = projectId;
            }
            
            if (!project) {
                throw new Error('Project not found');
            }
            
            this.currentProject = project;
            
            // Update recent projects
            await this.updateRecentProjects(project.id);
            
            this.dispatchEvent(new CustomEvent('projectLoaded', {
                detail: { project }
            }));
            
            console.log('✅ Project loaded:', project.name);
            return project;
            
        } catch (error) {
            console.error('❌ Failed to load project:', error);
            throw error;
        }
    }

    async loadFromDatabase(projectId) {
        if (!this.db) {
            throw new Error('Database not initialized');
        }
        
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['projects'], 'readonly');
            const store = transaction.objectStore('projects');
            
            const request = store.get(projectId);
            
            request.onsuccess = () => {
                resolve(request.result);
            };
            
            request.onerror = () => {
                reject(request.error);
            };
        });
    }

    async loadFromFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            
            reader.onload = (event) => {
                try {
                    const projectData = JSON.parse(event.target.result);
                    
                    // Validate project structure
                    if (!this.validateProjectStructure(projectData)) {
                        throw new Error('Invalid project file format');
                    }
                    
                    // Update metadata
                    projectData.lastModified = Date.now();
                    
                    resolve(projectData);
                } catch (error) {
                    reject(error);
                }
            };
            
            reader.onerror = () => {
                reject(new Error('Failed to read project file'));
            };
            
            reader.readAsText(file);
        });
    }

    validateProjectStructure(projectData) {
        const requiredFields = ['id', 'name', 'created', 'version'];
        return requiredFields.every(field => field in projectData);
    }

    async openProject() {
        try {
            if (this.hasFileSystemAccess) {
                // Use File System Access API
                return await this.openProjectWithFileSystem();
            } else {
                // Fallback to file input
                return await this.openProjectWithInput();
            }
        } catch (error) {
            if (error.name === 'AbortError') {
                // User cancelled
                return null;
            }
            throw error;
        }
    }

    async openProjectWithFileSystem() {
        const [fileHandle] = await window.showOpenFilePicker({
            types: [
                {
                    description: 'CapCut Clone Project Files',
                    accept: {
                        'application/json': ['.ccproj']
                    }
                }
            ],
            excludeAcceptAllOption: true,
            multiple: false
        });
        
        const file = await fileHandle.getFile();
        return await this.loadProject(file);
    }

    async openProjectWithInput() {
        return new Promise((resolve, reject) => {
            const input = document.createElement('input');
            input.type = 'file';
            input.accept = '.ccproj,application/json';
            
            input.onchange = async (event) => {
                const file = event.target.files[0];
                if (file) {
                    try {
                        const project = await this.loadProject(file);
                        resolve(project);
                    } catch (error) {
                        reject(error);
                    }
                } else {
                    resolve(null);
                }
                
                // Clean up
                document.body.removeChild(input);
            };
            
            input.oncancel = () => {
                resolve(null);
                document.body.removeChild(input);
            };
            
            // Add to DOM and trigger click
            input.style.display = 'none';
            document.body.appendChild(input);
            input.click();
        });
    }

    async exportProject(project = null) {
        const projectToExport = project || this.currentProject;
        if (!projectToExport) {
            throw new Error('No project to export');
        }
        
        const projectJson = JSON.stringify(projectToExport, null, 2);
        const blob = new Blob([projectJson], { type: 'application/json' });
        
        if (this.hasFileSystemAccess) {
            // Use File System Access API
            try {
                const fileHandle = await window.showSaveFilePicker({
                    suggestedName: `${projectToExport.name}.ccproj`,
                    types: [
                        {
                            description: 'CapCut Clone Project Files',
                            accept: {
                                'application/json': ['.ccproj']
                            }
                        }
                    ]
                });
                
                const writable = await fileHandle.createWritable();
                await writable.write(blob);
                await writable.close();
                
                console.log('✅ Project exported to file system');
            } catch (error) {
                if (error.name !== 'AbortError') {
                    throw error;
                }
            }
        } else {
            // Fallback to download
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `${projectToExport.name}.ccproj`;
            link.click();
            
            URL.revokeObjectURL(url);
            console.log('✅ Project downloaded');
        }
    }

    async getAllProjects() {
        if (!this.db) {
            return [];
        }
        
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['projects'], 'readonly');
            const store = transaction.objectStore('projects');
            
            const request = store.getAll();
            
            request.onsuccess = () => {
                const projects = request.result.sort((a, b) => b.lastModified - a.lastModified);
                resolve(projects);
            };
            
            request.onerror = () => {
                reject(request.error);
            };
        });
    }

    async getRecentProjects(limit = 5) {
        if (!this.db) {
            return [];
        }
        
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['recentProjects', 'projects'], 'readonly');
            const recentStore = transaction.objectStore('recentProjects');
            const projectStore = transaction.objectStore('projects');
            
            const recentIndex = recentStore.index('lastOpened');
            const request = recentIndex.openCursor(null, 'prev');
            
            const recentProjects = [];
            let count = 0;
            
            request.onsuccess = (event) => {
                const cursor = event.target.result;
                if (cursor && count < limit) {
                    const projectRequest = projectStore.get(cursor.value.projectId);
                    
                    projectRequest.onsuccess = () => {
                        if (projectRequest.result) {
                            recentProjects.push({
                                ...projectRequest.result,
                                lastOpened: cursor.value.lastOpened
                            });
                        }
                        count++;
                        
                        if (count >= limit) {
                            resolve(recentProjects);
                        } else {
                            cursor.continue();
                        }
                    };
                } else {
                    resolve(recentProjects);
                }
            };
            
            request.onerror = () => {
                reject(request.error);
            };
        });
    }

    async updateRecentProjects(projectId) {
        if (!this.db) return;
        
        const transaction = this.db.transaction(['recentProjects'], 'readwrite');
        const store = transaction.objectStore('recentProjects');
        
        const recentEntry = {
            projectId: projectId,
            lastOpened: Date.now()
        };
        
        store.put(recentEntry);
        
        return new Promise((resolve, reject) => {
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    }

    async deleteProject(projectId) {
        if (!this.db) {
            throw new Error('Database not initialized');
        }
        
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['projects', 'recentProjects'], 'readwrite');
            
            // Delete from projects store
            const projectStore = transaction.objectStore('projects');
            projectStore.delete(projectId);
            
            // Delete from recent projects
            const recentStore = transaction.objectStore('recentProjects');
            recentStore.delete(projectId);
            
            transaction.oncomplete = () => {
                this.dispatchEvent(new CustomEvent('projectDeleted', {
                    detail: { projectId }
                }));
                resolve();
            };
            
            transaction.onerror = () => reject(transaction.error);
        });
    }

    async duplicateProject(projectId) {
        const originalProject = await this.loadFromDatabase(projectId);
        if (!originalProject) {
            throw new Error('Project not found');
        }
        
        const duplicatedProject = {
            ...originalProject,
            id: this.generateProjectId(),
            name: `${originalProject.name} (Copy)`,
            created: Date.now(),
            lastModified: Date.now()
        };
        
        await this.saveToDatabase(duplicatedProject);
        
        this.dispatchEvent(new CustomEvent('projectDuplicated', {
            detail: { originalProject, duplicatedProject }
        }));
        
        return duplicatedProject;
    }

    async getLastProject() {
        try {
            const settings = await this.getSetting('lastProject');
            if (settings && settings.value) {
                return await this.loadFromDatabase(settings.value);
            }
        } catch (error) {
            console.warn('Could not load last project:', error);
        }
        return null;
    }

    async setLastProject(projectId) {
        await this.setSetting('lastProject', projectId);
    }

    async getSetting(key) {
        if (!this.db) return null;
        
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['settings'], 'readonly');
            const store = transaction.objectStore('settings');
            
            const request = store.get(key);
            
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });
    }

    async setSetting(key, value) {
        if (!this.db) return;
        
        return new Promise((resolve, reject) => {
            const transaction = this.db.transaction(['settings'], 'readwrite');
            const store = transaction.objectStore('settings');
            
            const setting = { key, value, updated: Date.now() };
            const request = store.put(setting);
            
            transaction.oncomplete = () => resolve();
            transaction.onerror = () => reject(transaction.error);
        });
    }

    generateProjectId() {
        return 'project_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9);
    }

    getCurrentProject() {
        return this.currentProject;
    }

    isProjectModified(project = null) {
        const proj = project || this.currentProject;
        if (!proj) return false;
        
        // This would need to be implemented based on tracking changes
        // For now, return false
        return false;
    }

    // Auto-save functionality
    async enableAutoSave(intervalMs = 300000) { // 5 minutes default
        if (this.autoSaveInterval) {
            clearInterval(this.autoSaveInterval);
        }
        
        this.autoSaveInterval = setInterval(async () => {
            if (this.currentProject && this.isProjectModified()) {
                try {
                    await this.saveProject();
                    console.log('🔄 Auto-saved project');
                } catch (error) {
                    console.warn('Auto-save failed:', error);
                }
            }
        }, intervalMs);
    }

    disableAutoSave() {
        if (this.autoSaveInterval) {
            clearInterval(this.autoSaveInterval);
            this.autoSaveInterval = null;
        }
    }

    // Project templates
    async createFromTemplate(templateId) {
        const templates = this.getProjectTemplates();
        const template = templates.find(t => t.id === templateId);
        
        if (!template) {
            throw new Error('Template not found');
        }
        
        const project = this.createNewProject(template.name);
        
        // Apply template settings
        project.settings = { ...project.settings, ...template.settings };
        project.timeline = { ...project.timeline, ...template.timeline };
        
        return project;
    }

    getProjectTemplates() {
        return [
            {
                id: 'youtube-landscape',
                name: 'YouTube Landscape',
                description: '16:9 format for YouTube videos',
                settings: {
                    resolution: { width: 1920, height: 1080 },
                    framerate: 30
                },
                timeline: {}
            },
            {
                id: 'instagram-story',
                name: 'Instagram Story',
                description: '9:16 vertical format for Instagram Stories',
                settings: {
                    resolution: { width: 1080, height: 1920 },
                    framerate: 30
                },
                timeline: {}
            },
            {
                id: 'square-social',
                name: 'Square Social Media',
                description: '1:1 format for social media posts',
                settings: {
                    resolution: { width: 1080, height: 1080 },
                    framerate: 30
                },
                timeline: {}
            }
        ];
    }

    destroy() {
        this.disableAutoSave();
        
        if (this.db) {
            this.db.close();
        }
    }
}
