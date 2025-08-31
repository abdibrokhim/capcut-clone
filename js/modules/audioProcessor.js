/**
 * Audio Processor Module
 * Handles audio processing, mixing, and effects using Web Audio API
 */

export class AudioProcessor extends EventTarget {
    constructor() {
        super();
        this.audioContext = null;
        this.masterGain = null;
        this.analyser = null;
        this.tracks = new Map();
        this.effects = new Map();
        this.isInitialized = false;
        
        // Audio processing parameters
        this.sampleRate = 48000;
        this.bufferSize = 4096;
        
        this.initialize();
    }

    async initialize() {
        try {
            // Create audio context
            this.audioContext = new (window.AudioContext || window.webkitAudioContext)({
                sampleRate: this.sampleRate
            });
            
            // Create master gain node
            this.masterGain = this.audioContext.createGain();
            this.masterGain.connect(this.audioContext.destination);
            
            // Create analyser for visualization
            this.analyser = this.audioContext.createAnalyser();
            this.analyser.fftSize = 2048;
            this.analyser.connect(this.masterGain);
            
            this.isInitialized = true;
            console.log('✅ Audio processor initialized');
            
        } catch (error) {
            console.error('❌ Failed to initialize audio processor:', error);
            throw error;
        }
    }

    async createAudioTrack(id, mediaItem) {
        if (!this.isInitialized) {
            await this.initialize();
        }
        
        try {
            const audioData = await this.loadAudioData(mediaItem);
            const audioBuffer = await this.audioContext.decodeAudioData(audioData);
            
            const track = {
                id,
                mediaItem,
                audioBuffer,
                source: null,
                gain: this.audioContext.createGain(),
                panner: this.audioContext.createStereoPanner(),
                effects: new Map(),
                isPlaying: false,
                startTime: 0,
                offset: 0
            };
            
            // Connect audio nodes
            track.gain.connect(track.panner);
            track.panner.connect(this.analyser);
            
            this.tracks.set(id, track);
            
            this.dispatchEvent(new CustomEvent('audioTrackCreated', {
                detail: { trackId: id, track }
            }));
            
            return track;
            
        } catch (error) {
            console.error('Failed to create audio track:', error);
            throw error;
        }
    }

    async loadAudioData(mediaItem) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            
            reader.onload = () => {
                resolve(reader.result);
            };
            
            reader.onerror = () => {
                reject(new Error('Failed to read audio file'));
            };
            
            reader.readAsArrayBuffer(mediaItem.file);
        });
    }

    playTrack(trackId, when = 0, offset = 0) {
        const track = this.tracks.get(trackId);
        if (!track || !track.audioBuffer) {
            console.warn('Track not found or not ready:', trackId);
            return;
        }
        
        // Stop existing source if playing
        if (track.source) {
            this.stopTrack(trackId);
        }
        
        // Create new buffer source
        track.source = this.audioContext.createBufferSource();
        track.source.buffer = track.audioBuffer;
        track.source.connect(track.gain);
        
        // Set playback parameters
        track.startTime = when || this.audioContext.currentTime;
        track.offset = offset;
        track.isPlaying = true;
        
        // Start playback
        track.source.start(track.startTime, track.offset);
        
        // Handle playback end
        track.source.onended = () => {
            track.isPlaying = false;
            track.source = null;
        };
        
        this.dispatchEvent(new CustomEvent('trackPlaybackStarted', {
            detail: { trackId, when, offset }
        }));
    }

    stopTrack(trackId) {
        const track = this.tracks.get(trackId);
        if (!track || !track.source) {
            return;
        }
        
        try {
            track.source.stop();
        } catch (error) {
            // Source might already be stopped
        }
        
        track.source = null;
        track.isPlaying = false;
        
        this.dispatchEvent(new CustomEvent('trackPlaybackStopped', {
            detail: { trackId }
        }));
    }

    pauseTrack(trackId) {
        const track = this.tracks.get(trackId);
        if (!track || !track.isPlaying) {
            return;
        }
        
        // Calculate current position
        const elapsed = this.audioContext.currentTime - track.startTime;
        track.offset = track.offset + elapsed;
        
        this.stopTrack(trackId);
    }

    setTrackVolume(trackId, volume) {
        const track = this.tracks.get(trackId);
        if (!track) return;
        
        // Smooth volume changes to avoid clicks
        const currentTime = this.audioContext.currentTime;
        track.gain.gain.cancelScheduledValues(currentTime);
        track.gain.gain.setTargetAtTime(volume, currentTime, 0.01);
        
        this.dispatchEvent(new CustomEvent('trackVolumeChanged', {
            detail: { trackId, volume }
        }));
    }

    setTrackPan(trackId, pan) {
        const track = this.tracks.get(trackId);
        if (!track) return;
        
        // Clamp pan value between -1 and 1
        const clampedPan = Math.max(-1, Math.min(1, pan));
        
        const currentTime = this.audioContext.currentTime;
        track.panner.pan.cancelScheduledValues(currentTime);
        track.panner.pan.setTargetAtTime(clampedPan, currentTime, 0.01);
        
        this.dispatchEvent(new CustomEvent('trackPanChanged', {
            detail: { trackId, pan: clampedPan }
        }));
    }

    setMasterVolume(volume) {
        const currentTime = this.audioContext.currentTime;
        this.masterGain.gain.cancelScheduledValues(currentTime);
        this.masterGain.gain.setTargetAtTime(volume, currentTime, 0.01);
        
        this.dispatchEvent(new CustomEvent('masterVolumeChanged', {
            detail: { volume }
        }));
    }

    // Audio effects
    addEffect(trackId, effectType, parameters = {}) {
        const track = this.tracks.get(trackId);
        if (!track) return;
        
        let effect = null;
        
        switch (effectType) {
            case 'reverb':
                effect = this.createReverbEffect(parameters);
                break;
            case 'delay':
                effect = this.createDelayEffect(parameters);
                break;
            case 'compressor':
                effect = this.createCompressorEffect(parameters);
                break;
            case 'equalizer':
                effect = this.createEqualizerEffect(parameters);
                break;
            case 'distortion':
                effect = this.createDistortionEffect(parameters);
                break;
            case 'chorus':
                effect = this.createChorusEffect(parameters);
                break;
            default:
                console.warn('Unknown effect type:', effectType);
                return;
        }
        
        if (effect) {
            // Insert effect into signal chain
            track.panner.disconnect();
            track.panner.connect(effect.input);
            effect.output.connect(this.analyser);
            
            track.effects.set(effectType, effect);
            
            this.dispatchEvent(new CustomEvent('effectAdded', {
                detail: { trackId, effectType, parameters }
            }));
        }
    }

    removeEffect(trackId, effectType) {
        const track = this.tracks.get(trackId);
        if (!track) return;
        
        const effect = track.effects.get(effectType);
        if (!effect) return;
        
        // Remove effect from signal chain
        track.panner.disconnect();
        track.panner.connect(this.analyser);
        
        // Clean up effect nodes
        if (effect.cleanup) {
            effect.cleanup();
        }
        
        track.effects.delete(effectType);
        
        this.dispatchEvent(new CustomEvent('effectRemoved', {
            detail: { trackId, effectType }
        }));
    }

    createReverbEffect(parameters = {}) {
        const { roomSize = 0.5, damping = 0.5, wet = 0.3 } = parameters;
        
        const convolver = this.audioContext.createConvolver();
        const dryGain = this.audioContext.createGain();
        const wetGain = this.audioContext.createGain();
        const mixer = this.audioContext.createGain();
        
        // Create impulse response for reverb
        const impulseBuffer = this.createReverbImpulse(roomSize, damping);
        convolver.buffer = impulseBuffer;
        
        dryGain.gain.value = 1 - wet;
        wetGain.gain.value = wet;
        
        return {
            input: {
                connect: (destination) => {
                    dryGain.connect(destination);
                    convolver.connect(wetGain);
                    wetGain.connect(destination);
                }
            },
            output: mixer,
            cleanup: () => {
                convolver.disconnect();
                dryGain.disconnect();
                wetGain.disconnect();
                mixer.disconnect();
            }
        };
    }

    createReverbImpulse(roomSize, damping) {
        const length = this.sampleRate * roomSize * 2;
        const buffer = this.audioContext.createBuffer(2, length, this.sampleRate);
        
        for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
            const channelData = buffer.getChannelData(channel);
            
            for (let i = 0; i < length; i++) {
                const decay = Math.pow(1 - (i / length), damping * 10);
                channelData[i] = (Math.random() * 2 - 1) * decay;
            }
        }
        
        return buffer;
    }

    createDelayEffect(parameters = {}) {
        const { time = 0.3, feedback = 0.4, wet = 0.3 } = parameters;
        
        const delay = this.audioContext.createDelay();
        const feedback_node = this.audioContext.createGain();
        const wet_node = this.audioContext.createGain();
        const dry_node = this.audioContext.createGain();
        const mixer = this.audioContext.createGain();
        
        delay.delayTime.value = time;
        feedback_node.gain.value = feedback;
        wet_node.gain.value = wet;
        dry_node.gain.value = 1 - wet;
        
        // Connect nodes
        delay.connect(feedback_node);
        feedback_node.connect(delay);
        delay.connect(wet_node);
        wet_node.connect(mixer);
        dry_node.connect(mixer);
        
        return {
            input: {
                connect: (destination) => {
                    delay.connect(destination);
                    dry_node.connect(destination);
                }
            },
            output: mixer,
            cleanup: () => {
                delay.disconnect();
                feedback_node.disconnect();
                wet_node.disconnect();
                dry_node.disconnect();
                mixer.disconnect();
            }
        };
    }

    createCompressorEffect(parameters = {}) {
        const { 
            threshold = -24,
            knee = 30,
            ratio = 12,
            attack = 0.003,
            release = 0.25
        } = parameters;
        
        const compressor = this.audioContext.createDynamicsCompressor();
        
        compressor.threshold.value = threshold;
        compressor.knee.value = knee;
        compressor.ratio.value = ratio;
        compressor.attack.value = attack;
        compressor.release.value = release;
        
        return {
            input: compressor,
            output: compressor,
            cleanup: () => {
                compressor.disconnect();
            }
        };
    }

    createEqualizerEffect(parameters = {}) {
        const { 
            low = 0,
            mid = 0, 
            high = 0,
            lowFreq = 320,
            highFreq = 3200
        } = parameters;
        
        const lowFilter = this.audioContext.createBiquadFilter();
        const midFilter = this.audioContext.createBiquadFilter();
        const highFilter = this.audioContext.createBiquadFilter();
        
        // Low shelf filter
        lowFilter.type = 'lowshelf';
        lowFilter.frequency.value = lowFreq;
        lowFilter.gain.value = low;
        
        // Peaking filter for mids
        midFilter.type = 'peaking';
        midFilter.frequency.value = Math.sqrt(lowFreq * highFreq);
        midFilter.gain.value = mid;
        midFilter.Q.value = 0.5;
        
        // High shelf filter
        highFilter.type = 'highshelf';
        highFilter.frequency.value = highFreq;
        highFilter.gain.value = high;
        
        // Chain filters
        lowFilter.connect(midFilter);
        midFilter.connect(highFilter);
        
        return {
            input: lowFilter,
            output: highFilter,
            cleanup: () => {
                lowFilter.disconnect();
                midFilter.disconnect();
                highFilter.disconnect();
            }
        };
    }

    createDistortionEffect(parameters = {}) {
        const { amount = 20, oversample = '4x' } = parameters;
        
        const waveshaper = this.audioContext.createWaveShaper();
        
        // Create distortion curve
        const samples = 44100;
        const curve = new Float32Array(samples);
        const deg = Math.PI / 180;
        
        for (let i = 0; i < samples; i++) {
            const x = (i * 2) / samples - 1;
            curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
        }
        
        waveshaper.curve = curve;
        waveshaper.oversample = oversample;
        
        return {
            input: waveshaper,
            output: waveshaper,
            cleanup: () => {
                waveshaper.disconnect();
            }
        };
    }

    createChorusEffect(parameters = {}) {
        const { rate = 1.5, depth = 0.35, delay = 0.045 } = parameters;
        
        const delayNode = this.audioContext.createDelay();
        const lfoGain = this.audioContext.createGain();
        const oscillator = this.audioContext.createOscillator();
        const dryGain = this.audioContext.createGain();
        const wetGain = this.audioContext.createGain();
        const mixer = this.audioContext.createGain();
        
        delayNode.delayTime.value = delay;
        lfoGain.gain.value = depth * delay;
        oscillator.frequency.value = rate;
        dryGain.gain.value = 0.5;
        wetGain.gain.value = 0.5;
        
        oscillator.connect(lfoGain);
        lfoGain.connect(delayNode.delayTime);
        delayNode.connect(wetGain);
        wetGain.connect(mixer);
        dryGain.connect(mixer);
        
        oscillator.start();
        
        return {
            input: {
                connect: (destination) => {
                    delayNode.connect(destination);
                    dryGain.connect(destination);
                }
            },
            output: mixer,
            cleanup: () => {
                oscillator.stop();
                delayNode.disconnect();
                lfoGain.disconnect();
                oscillator.disconnect();
                dryGain.disconnect();
                wetGain.disconnect();
                mixer.disconnect();
            }
        };
    }

    // Audio analysis and visualization
    getFrequencyData() {
        if (!this.analyser) return null;
        
        const bufferLength = this.analyser.frequencyBinCount;
        const dataArray = new Uint8Array(bufferLength);
        this.analyser.getByteFrequencyData(dataArray);
        
        return dataArray;
    }

    getWaveformData() {
        if (!this.analyser) return null;
        
        const bufferLength = this.analyser.fftSize;
        const dataArray = new Uint8Array(bufferLength);
        this.analyser.getByteTimeDomainData(dataArray);
        
        return dataArray;
    }

    // Utility methods
    getCurrentTime() {
        return this.audioContext ? this.audioContext.currentTime : 0;
    }

    suspend() {
        if (this.audioContext && this.audioContext.state === 'running') {
            return this.audioContext.suspend();
        }
    }

    resume() {
        if (this.audioContext && this.audioContext.state === 'suspended') {
            return this.audioContext.resume();
        }
    }

    // Clean up
    removeTrack(trackId) {
        const track = this.tracks.get(trackId);
        if (!track) return;
        
        // Stop playback
        this.stopTrack(trackId);
        
        // Clean up effects
        for (const [effectType, effect] of track.effects) {
            if (effect.cleanup) {
                effect.cleanup();
            }
        }
        
        // Disconnect nodes
        track.gain.disconnect();
        track.panner.disconnect();
        
        this.tracks.delete(trackId);
        
        this.dispatchEvent(new CustomEvent('trackRemoved', {
            detail: { trackId }
        }));
    }

    clear() {
        // Stop all tracks
        for (const trackId of this.tracks.keys()) {
            this.removeTrack(trackId);
        }
        
        this.tracks.clear();
    }

    destroy() {
        this.clear();
        
        if (this.audioContext) {
            this.audioContext.close();
        }
    }
}
