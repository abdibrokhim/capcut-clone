/**
 * WebGPU Renderer Module
 * Handles high-performance video rendering using WebGPU
 */

export class WebGPURenderer extends EventTarget {
    constructor() {
        super();
        this.device = null;
        this.adapter = null;
        this.context = null;
        this.canvas = null;
        this.renderPipeline = null;
        this.computePipeline = null;
        this.uniformBuffer = null;
        this.sampler = null;
        this.bindGroups = new Map();
        this.textures = new Map();
        this.isInitialized = false;
        
        // Shader sources
        this.vertexShaderSource = this.getVertexShader();
        this.fragmentShaderSource = this.getFragmentShader();
        this.computeShaderSource = this.getComputeShader();
    }

    async initialize() {
        try {
            if (!navigator.gpu) {
                throw new Error('WebGPU is not supported in this browser');
            }

            // Get canvas
            this.canvas = document.getElementById('preview-canvas');
            if (!this.canvas) {
                throw new Error('Preview canvas not found');
            }

            // Request adapter
            this.adapter = await navigator.gpu.requestAdapter({
                powerPreference: 'high-performance'
            });

            if (!this.adapter) {
                throw new Error('Failed to get WebGPU adapter');
            }

            // Request device
            this.device = await this.adapter.requestDevice({
                requiredFeatures: [],
                requiredLimits: {}
            });

            // Get context
            this.context = this.canvas.getContext('webgpu');
            if (!this.context) {
                throw new Error('Failed to get WebGPU context');
            }

            // Configure context
            const canvasFormat = navigator.gpu.getPreferredCanvasFormat();
            this.context.configure({
                device: this.device,
                format: canvasFormat,
                alphaMode: 'premultiplied'
            });

            // Create render pipeline
            await this.createRenderPipeline();

            // Create compute pipeline for effects
            await this.createComputePipeline();

            // Create uniform buffer
            this.createUniformBuffer();

            // Create sampler
            this.sampler = this.device.createSampler({
                magFilter: 'linear',
                minFilter: 'linear',
            });

            this.isInitialized = true;
            console.log('✅ WebGPU renderer initialized successfully');

        } catch (error) {
            console.error('❌ Failed to initialize WebGPU renderer:', error);
            throw error;
        }
    }

    async createRenderPipeline() {
        const vertexShaderModule = this.device.createShaderModule({
            code: this.vertexShaderSource
        });

        const fragmentShaderModule = this.device.createShaderModule({
            code: this.fragmentShaderSource
        });

        this.renderPipeline = this.device.createRenderPipeline({
            layout: 'auto',
            vertex: {
                module: vertexShaderModule,
                entryPoint: 'vs_main'
            },
            fragment: {
                module: fragmentShaderModule,
                entryPoint: 'fs_main',
                targets: [{
                    format: navigator.gpu.getPreferredCanvasFormat()
                }]
            },
            primitive: {
                topology: 'triangle-strip'
            }
        });
    }

    async createComputePipeline() {
        const computeShaderModule = this.device.createShaderModule({
            code: this.computeShaderSource
        });

        this.computePipeline = this.device.createComputePipeline({
            layout: 'auto',
            compute: {
                module: computeShaderModule,
                entryPoint: 'cs_main'
            }
        });
    }

    createUniformBuffer() {
        // Uniform buffer for transformation matrices and effects parameters
        const uniformData = new Float32Array(64); // 4x4 matrix + effects params
        
        this.uniformBuffer = this.device.createBuffer({
            size: uniformData.byteLength,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        });

        // Initialize with identity matrix
        const identityMatrix = new Float32Array([
            1, 0, 0, 0,
            0, 1, 0, 0,
            0, 0, 1, 0,
            0, 0, 0, 1
        ]);
        
        this.device.queue.writeBuffer(this.uniformBuffer, 0, identityMatrix);
    }

    async renderFrame(videoFrame, transformations = {}, effects = {}) {
        if (!this.isInitialized || !videoFrame) {
            return;
        }

        try {
            // Support both HTMLVideoElement and VideoFrame inputs
            const externalTexture = this.device.importExternalTexture({
                source: (typeof HTMLVideoElement !== 'undefined' && videoFrame instanceof HTMLVideoElement)
                    ? videoFrame
                    : videoFrame
            });



            // Update uniform buffer with transformations and effects
            this.updateUniforms(transformations, effects);

            // Create bind group for this frame
            const bindGroup = this.device.createBindGroup({
                layout: this.renderPipeline.getBindGroupLayout(0),
                entries: [
                    {
                        binding: 0,
                        resource: externalTexture
                    },
                    {
                        binding: 1,
                        resource: this.sampler
                    },
                    {
                        binding: 2,
                        resource: {
                            buffer: this.uniformBuffer
                        }
                    }
                ]
            });

            // Begin render pass
            const commandEncoder = this.device.createCommandEncoder();
            const renderPass = commandEncoder.beginRenderPass({
                colorAttachments: [{
                    view: this.context.getCurrentTexture().createView(),
                    clearValue: { r: 0, g: 0, b: 0, a: 1 },
                    loadOp: 'clear',
                    storeOp: 'store'
                }]
            });

            // Set pipeline and bind group
            renderPass.setPipeline(this.renderPipeline);
            renderPass.setBindGroup(0, bindGroup);

            // Draw fullscreen quad
            renderPass.draw(4);
            renderPass.end();

            // Submit commands
            this.device.queue.submit([commandEncoder.finish()]);

        } catch (error) {
            console.error('Error rendering frame:', error);
        }
    }

    async renderMultipleLayers(layers) {
        if (!this.isInitialized || !layers.length) {
            return;
        }

        try {


            const commandEncoder = this.device.createCommandEncoder();
            const renderPass = commandEncoder.beginRenderPass({
                colorAttachments: [{
                    view: this.context.getCurrentTexture().createView(),
                    clearValue: { r: 0, g: 0, b: 0, a: 1 },
                    loadOp: 'clear',
                    storeOp: 'store'
                }]
            });

            renderPass.setPipeline(this.renderPipeline);

            // Render each layer
            for (const layer of layers) {
                if (layer.videoFrame) {
                    const externalTexture = this.device.importExternalTexture({
                        source: (typeof HTMLVideoElement !== 'undefined' && layer.videoFrame instanceof HTMLVideoElement)
                            ? layer.videoFrame
                            : layer.videoFrame
                    });

                    this.updateUniforms(layer.transformations || {}, layer.effects || {});

                    const bindGroup = this.device.createBindGroup({
                        layout: this.renderPipeline.getBindGroupLayout(0),
                        entries: [
                            {
                                binding: 0,
                                resource: externalTexture
                            },
                            {
                                binding: 1,
                                resource: this.sampler
                            },
                            {
                                binding: 2,
                                resource: {
                                    buffer: this.uniformBuffer
                                }
                            }
                        ]
                    });

                    renderPass.setBindGroup(0, bindGroup);
                    renderPass.draw(4);
                }
            }

            renderPass.end();
            this.device.queue.submit([commandEncoder.finish()]);

        } catch (error) {
            console.error('Error rendering multiple layers:', error);
        }
    }

    updateUniforms(transformations, effects) {
        const uniformData = new Float32Array(64);
        
        // Create transformation matrix
        const matrix = this.createTransformationMatrix(transformations);
        uniformData.set(matrix, 0);
        
        // Set effects parameters
        const effectsStart = 16;
        uniformData[effectsStart] = effects.brightness || 0;
        uniformData[effectsStart + 1] = effects.contrast || 0;
        uniformData[effectsStart + 2] = effects.saturation || 0;
        uniformData[effectsStart + 3] = effects.hue || 0;
        uniformData[effectsStart + 4] = effects.opacity !== undefined ? effects.opacity : 1;
        uniformData[effectsStart + 5] = effects.blur || 0;

        this.device.queue.writeBuffer(this.uniformBuffer, 0, uniformData);
    }

    createTransformationMatrix(transformations) {
        const {
            positionX = 0,
            positionY = 0,
            scaleX = 1,
            scaleY = 1,
            rotation = 0
        } = transformations;

        const cos = Math.cos(rotation);
        const sin = Math.sin(rotation);

        // Combined transformation matrix (scale, rotate, translate)
        return new Float32Array([
            scaleX * cos, scaleX * -sin, 0, positionX,
            scaleY * sin, scaleY * cos,  0, positionY,
            0,           0,             1, 0,
            0,           0,             0, 1
        ]);
    }

    async applyEffect(inputTexture, effect, parameters) {
        if (!this.isInitialized) {
            return inputTexture;
        }

        // TODO: Implement specific effect processing using compute shaders
        // This would involve creating effect-specific compute pipelines
        
        return inputTexture;
    }

    createTexture(width, height, format = 'rgba8unorm') {
        return this.device.createTexture({
            size: [width, height],
            format: format,
            usage: GPUTextureUsage.TEXTURE_BINDING | 
                   GPUTextureUsage.COPY_DST | 
                   GPUTextureUsage.RENDER_ATTACHMENT
        });
    }

    clear() {
        if (!this.isInitialized) return;

        const commandEncoder = this.device.createCommandEncoder();
        const renderPass = commandEncoder.beginRenderPass({
            colorAttachments: [{
                view: this.context.getCurrentTexture().createView(),
                clearValue: { r: 0, g: 0, b: 0, a: 1 },
                loadOp: 'clear',
                storeOp: 'store'
            }]
        });
        renderPass.end();
        this.device.queue.submit([commandEncoder.finish()]);
    }

    resize(width, height) {
        if (this.canvas) {
            this.canvas.width = width;
            this.canvas.height = height;
        }
    }

    getVertexShader() {
        return `
            struct VertexOutput {
                @builtin(position) position: vec4<f32>,
                @location(0) uv: vec2<f32>,
            }

            @vertex
            fn vs_main(@builtin(vertex_index) vertexIndex: u32) -> VertexOutput {
                var pos = array<vec2<f32>, 4>(
                    vec2<f32>(-1.0, -1.0),
                    vec2<f32>( 1.0, -1.0),
                    vec2<f32>(-1.0,  1.0),
                    vec2<f32>( 1.0,  1.0)
                );

                var uv = array<vec2<f32>, 4>(
                    vec2<f32>(0.0, 1.0),
                    vec2<f32>(1.0, 1.0),
                    vec2<f32>(0.0, 0.0),
                    vec2<f32>(1.0, 0.0)
                );

                var output: VertexOutput;
                output.position = vec4<f32>(pos[vertexIndex], 0.0, 1.0);
                output.uv = uv[vertexIndex];
                return output;
            }
        `;
    }

    getFragmentShader() {
        return `
            struct Uniforms {
                transform: mat4x4<f32>,
                brightness: f32,
                contrast: f32,
                saturation: f32,
                hue: f32,
                opacity: f32,
                blur: f32,
            }

            @group(0) @binding(0) var videoTexture: texture_external;
            @group(0) @binding(1) var textureSampler: sampler;
            @group(0) @binding(2) var<uniform> uniforms: Uniforms;

            fn adjustColor(color: vec3<f32>) -> vec3<f32> {
                var result = color;
                
                // Brightness
                result += uniforms.brightness;
                
                // Contrast
                result = (result - 0.5) * (1.0 + uniforms.contrast) + 0.5;
                
                // Saturation
                let luminance = dot(result, vec3<f32>(0.299, 0.587, 0.114));
                result = mix(vec3<f32>(luminance), result, 1.0 + uniforms.saturation);
                
                // Clamp to valid range
                result = clamp(result, vec3<f32>(0.0), vec3<f32>(1.0));
                
                return result;
            }

            @fragment
            fn fs_main(@location(0) uv: vec2<f32>) -> @location(0) vec4<f32> {
                var color = textureSampleBaseClampToEdge(videoTexture, textureSampler, uv);
                
                // Apply color adjustments
                color = vec4<f32>(adjustColor(color.rgb), color.a);
                
                // Apply opacity
                color.a *= uniforms.opacity;
                
                return color;
            }
        `;
    }

    getComputeShader() {
        return `
            struct Params {
                width: u32,
                height: u32,
                effectType: u32,
                strength: f32,
            }

            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: Params;

            @compute @workgroup_size(8, 8)
            fn cs_main(@builtin(global_invocation_id) id: vec3<u32>) {
                let coords = vec2<i32>(i32(id.x), i32(id.y));
                let dimensions = vec2<i32>(i32(params.width), i32(params.height));
                
                if (coords.x >= dimensions.x || coords.y >= dimensions.y) {
                    return;
                }

                var color = textureLoad(inputTexture, coords, 0);
                
                // Apply effect based on effectType
                switch params.effectType {
                    case 1u: { // Blur
                        color = applyBlur(coords, dimensions);
                    }
                    case 2u: { // Sharpen
                        color = applySharpen(coords, dimensions);
                    }
                    default: {
                        // No effect
                    }
                }
                
                textureStore(outputTexture, coords, color);
            }

            fn applyBlur(coords: vec2<i32>, dimensions: vec2<i32>) -> vec4<f32> {
                let radius = i32(params.strength * 5.0);
                var sum = vec4<f32>(0.0);
                var count = 0.0;
                
                for (var x = -radius; x <= radius; x++) {
                    for (var y = -radius; y <= radius; y++) {
                        let sampleCoords = coords + vec2<i32>(x, y);
                        if (sampleCoords.x >= 0 && sampleCoords.x < dimensions.x &&
                            sampleCoords.y >= 0 && sampleCoords.y < dimensions.y) {
                            sum += textureLoad(inputTexture, sampleCoords, 0);
                            count += 1.0;
                        }
                    }
                }
                
                return sum / count;
            }

            fn applySharpen(coords: vec2<i32>, dimensions: vec2<i32>) -> vec4<f32> {
                let center = textureLoad(inputTexture, coords, 0);
                var sum = vec4<f32>(0.0);
                
                // Sharpen kernel
                let kernel = array<f32, 9>(
                     0.0, -1.0,  0.0,
                    -1.0,  5.0, -1.0,
                     0.0, -1.0,  0.0
                );
                
                var idx = 0;
                for (var y = -1; y <= 1; y++) {
                    for (var x = -1; x <= 1; x++) {
                        let sampleCoords = coords + vec2<i32>(x, y);
                        if (sampleCoords.x >= 0 && sampleCoords.x < dimensions.x &&
                            sampleCoords.y >= 0 && sampleCoords.y < dimensions.y) {
                            sum += textureLoad(inputTexture, sampleCoords, 0) * kernel[idx];
                        }
                        idx++;
                    }
                }
                
                return mix(center, sum, params.strength);
            }
        `;
    }

    destroy() {
        // Clean up resources
        if (this.uniformBuffer) {
            this.uniformBuffer.destroy();
        }
        
        for (const texture of this.textures.values()) {
            texture.destroy();
        }
        
        this.textures.clear();
        this.bindGroups.clear();
        this.isInitialized = false;
    }
}
