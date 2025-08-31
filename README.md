# CapCut Clone - Web Video Editor

A powerful web-based video editor built with modern web technologies including WebGPU, WebCodecs, and WebAssembly. This project demonstrates the capabilities of browser-based video editing without the need for server-side processing.

## Features

### 🎬 Core Video Editing
- **Multi-track timeline** with video, audio, and image support
- **Drag-and-drop** media import and timeline editing
- **Real-time preview** with WebGPU-accelerated rendering
- **Clip manipulation** (trim, split, move, resize)
- **Keyframe animation** for properties over time

### 🎨 Effects & Filters
- **Color adjustments** (brightness, contrast, saturation, hue)
- **Visual effects** (blur, sharpen, vignette, grayscale, sepia, vintage)
- **Real-time GPU processing** using WebGPU compute shaders
- **Customizable effect parameters**

### 🔊 Audio Processing
- **Multi-track audio mixing** with Web Audio API
- **Volume and panning controls**
- **Audio effects** (reverb, delay, compression, EQ, distortion, chorus)
- **Real-time audio analysis** and visualization

### 💾 Project Management
- **Save/load projects** with IndexedDB storage
- **Export functionality** with multiple formats (MP4, WebM)
- **Auto-save** capabilities
- **Project templates** for common formats

### 🚀 Performance
- **WebGPU rendering** for high-performance graphics
- **Web Workers** for background processing
- **Frame caching** for smooth playback
- **Hardware-accelerated** encoding/decoding with WebCodecs

## Technology Stack

- **HTML5** - Application structure
- **CSS3** - Modern styling with CSS Grid/Flexbox
- **JavaScript ES6+** - Modern JavaScript features
- **WebGPU** - GPU-accelerated rendering and compute shaders
- **WebCodecs** - Hardware-accelerated video/audio processing
- **Web Audio API** - Advanced audio processing
- **IndexedDB** - Client-side data storage
- **Web Workers** - Background processing
- **File System Access API** - Modern file operations

## Browser Requirements

This application requires a modern browser with support for:
- WebGPU (Chrome 113+, Edge 113+)
- WebCodecs (Chrome 94+, Edge 94+)
- Web Audio API (Most modern browsers)
- IndexedDB (All modern browsers)

### Recommended Browsers
- **Chrome 113+** (Best support)
- **Microsoft Edge 113+** (Best support)
- Other Chromium-based browsers with experimental features enabled

## Project Structure

```
capcut-clone/
├── index.html                 # Main application HTML
├── styles/
│   ├── main.css              # Core application styles
│   ├── ui.css                # UI component styles
│   └── timeline.css          # Timeline-specific styles
├── js/
│   ├── main.js               # Application entry point
│   └── modules/
│       ├── webgpuRenderer.js # WebGPU rendering engine
│       ├── mediaManager.js   # Media import/management
│       ├── timeline.js       # Timeline logic
│       ├── previewRenderer.js # Video playback engine
│       ├── ui.js             # UI management
│       ├── projectManager.js # Project save/load
│       ├── effectsProcessor.js # Video effects
│       ├── audioProcessor.js # Audio processing
│       └── exportManager.js  # Video export
├── DOCS.md                   # Detailed architecture documentation
└── README.md                 # This file
```

## Getting Started

1. **Clone or download** the project files
2. **Serve the files** using a local web server (required for module imports)
   ```bash
   # Using Python
   python -m http.server 8000
   
   # Using Node.js
   npx serve .
   
   # Using PHP
   php -S localhost:8000
   ```
3. **Open your browser** and navigate to `http://localhost:8000`
4. **Start editing!** Import media files and begin creating your video

### Development Server

For development, you can use any static file server. The application uses ES6 modules, so it must be served over HTTP(S), not opened directly as a file.

## Usage Guide

### Importing Media
1. Click the "Import" button in the media library
2. Select video, audio, or image files from your computer
3. Files will be processed and thumbnails generated automatically

### Basic Editing
1. **Drag media** from the media library to the timeline
2. **Trim clips** by dragging the edges
3. **Move clips** by dragging them to new positions
4. **Split clips** using the split tool
5. **Adjust properties** using the properties panel

### Applying Effects
1. Select a clip on the timeline
2. Go to the "Effects" tab in the properties panel
3. Click effect buttons to apply/remove effects
4. Adjust parameters using the color controls

### Audio Editing
1. Import audio files or use audio from video clips
2. Adjust volume and panning in the audio properties
3. Add audio effects for enhanced sound

### Exporting
1. Click the "Export" button in the toolbar
2. Choose format (MP4 or WebM) and quality settings
3. Click "Export" to render your video
4. The final video will be downloaded automatically

## Performance Tips

- **Use lower preview quality** during editing for better performance
- **Keep project duration reasonable** (under 10 minutes for best performance)
- **Close other browser tabs** to free up GPU resources
- **Use Chrome or Edge** for best WebGPU performance

## Known Limitations

- **Browser Support**: Requires very modern browsers with WebGPU support
- **File Size**: Large video files may cause performance issues
- **Codec Support**: Limited to codecs supported by WebCodecs API
- **Real-time Effects**: Some complex effects may impact playback performance

## Architecture

This application follows a modular architecture with separate modules for different functionality:

- **Main Application**: Orchestrates all modules and handles global events
- **WebGPU Renderer**: Handles high-performance video rendering
- **Media Manager**: Manages media files, thumbnails, and metadata
- **Timeline**: Manages clip arrangement and timeline logic
- **Preview Renderer**: Handles video playback and frame rendering
- **Effects Processor**: Applies video effects using GPU compute shaders
- **Audio Processor**: Handles audio mixing and effects
- **Export Manager**: Manages video export and encoding
- **Project Manager**: Handles project save/load operations
- **UI Manager**: Manages user interface interactions

For detailed technical information, see [DOCS.md](DOCS.md).

## Contributing

This is an educational project demonstrating modern web video editing capabilities. Feel free to:

- Report issues or bugs
- Suggest new features
- Submit improvements
- Use as a learning resource

## License

This project is open source and available under the MIT License.

## Acknowledgments

- Built with modern web standards and APIs
- Inspired by professional video editing software
- Demonstrates the power of web-based media processing

---

**Note**: This is an experimental application showcasing cutting-edge web technologies. Browser support is limited to the latest versions of Chromium-based browsers.
