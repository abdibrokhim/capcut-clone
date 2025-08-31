# 🚀 Quick Start Guide

## Getting Started with CapCut Clone

### Step 1: Start the Application

**Option 1: Using Python (Recommended)**
```bash
python3 serve.py
```

**Option 2: Using npm**
```bash
npm run start
```

**Option 3: Manual server**
```bash
# Using Python's built-in server
python3 -m http.server 8000

# Using Node.js serve
npx serve . -l 8000
```

### Step 2: Open in Browser

Navigate to `http://localhost:8000` in:
- **Chrome 113+** (Best support)
- **Microsoft Edge 113+** (Best support)

### Step 3: Try the Demo

1. **Add Demo Content**: Click "Add Demo Content" in the media library to get started with sample media
2. **Import Your Media**: Click "Import" to add your own video, audio, or image files
3. **Drag to Timeline**: Drag media from the library to the timeline tracks
4. **Edit & Adjust**: Use the properties panel to adjust colors, effects, and transformations
5. **Preview**: Click the play button to preview your video
6. **Export**: Click "Export" to render and download your final video

### Browser Requirements

⚠️ **Important**: This application requires cutting-edge browser features:

- **WebGPU Support**: Chrome/Edge 113+
- **WebCodecs Support**: Chrome/Edge 94+
- **Hardware Acceleration**: Enabled graphics drivers

### Troubleshooting

**"WebGPU not supported" Error:**
- Make sure you're using Chrome 113+ or Edge 113+
- Enable hardware acceleration in browser settings
- Update your graphics drivers

**"Failed to import media" Error:**
- Try using the "Add Demo Content" button first
- Ensure your media files are supported formats (MP4, JPG, PNG, MP3, etc.)
- Check browser console for detailed error messages

**Performance Issues:**
- Lower the preview quality in preview settings
- Close other browser tabs to free up GPU resources
- Use smaller/shorter media files for testing

### Features to Try

1. **Timeline Editing**
   - Drag clips to rearrange
   - Trim clips by dragging edges
   - Split clips with the split tool

2. **Effects & Filters**
   - Select a clip and go to Effects tab
   - Try color adjustments (brightness, contrast, etc.)
   - Apply artistic effects (vintage, grayscale, etc.)

3. **Audio Mixing**
   - Import audio files
   - Adjust volume and panning
   - Layer multiple audio tracks

4. **Project Management**
   - Save your project with Ctrl+S
   - Export videos in different qualities
   - Projects are automatically saved to browser storage

### Tips for Best Experience

- **Use demo content first** to test the interface
- **Start with short clips** (under 30 seconds) for better performance
- **Try different effects** to see real-time GPU processing
- **Export in lower quality first** to test the export pipeline
- **Check the browser console** for detailed logs and debugging info

### Need Help?

Check the full [README.md](README.md) for detailed technical information and the complete feature list.

---

**🎬 Happy Editing!** This is a showcase of modern web technology capabilities - enjoy exploring what's possible in the browser!
