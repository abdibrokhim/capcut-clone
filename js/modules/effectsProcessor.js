/**
 * Effects Processor Module
 * Handles video effects and filters using WebGPU compute shaders
 */

export class EffectsProcessor extends EventTarget {
    constructor(webgpuRenderer) {
        super();
        this.webgpuRenderer = webgpuRenderer;
        this.device = null;
        this.effectPipelines = new Map();
        this.effectBuffers = new Map();
        this.availableEffects = new Map();
        
        this.initialize();
    }

    async initialize() {
        if (!this.webgpuRenderer || !this.webgpuRenderer.device) {
            throw new Error('WebGPU renderer not available');
        }
        
        this.device = this.webgpuRenderer.device;
        
        // Register built-in effects
        await this.registerBuiltInEffects();
        
        console.log('✅ Effects processor initialized');
    }

    async registerBuiltInEffects() {
        // Color adjustment effects
        await this.registerEffect('brightness', {
            name: 'Brightness',
            category: 'color',
            parameters: {
                intensity: { type: 'float', min: -1, max: 1, default: 0, step: 0.01 }
            },
            shader: this.getBrightnessShader()
        });

        await this.registerEffect('contrast', {
            name: 'Contrast',
            category: 'color',
            parameters: {
                intensity: { type: 'float', min: -1, max: 1, default: 0, step: 0.01 }
            },
            shader: this.getContrastShader()
        });

        await this.registerEffect('saturation', {
            name: 'Saturation',
            category: 'color',
            parameters: {
                intensity: { type: 'float', min: -1, max: 1, default: 0, step: 0.01 }
            },
            shader: this.getSaturationShader()
        });

        await this.registerEffect('hue', {
            name: 'Hue Shift',
            category: 'color',
            parameters: {
                shift: { type: 'float', min: -180, max: 180, default: 0, step: 1 }
            },
            shader: this.getHueShader()
        });

        // Filter effects
        await this.registerEffect('blur', {
            name: 'Gaussian Blur',
            category: 'filter',
            parameters: {
                radius: { type: 'float', min: 0, max: 20, default: 5, step: 0.1 },
                strength: { type: 'float', min: 0, max: 1, default: 1, step: 0.01 }
            },
            shader: this.getBlurShader()
        });

        await this.registerEffect('sharpen', {
            name: 'Sharpen',
            category: 'filter',
            parameters: {
                intensity: { type: 'float', min: 0, max: 2, default: 1, step: 0.01 }
            },
            shader: this.getSharpenShader()
        });

        await this.registerEffect('vignette', {
            name: 'Vignette',
            category: 'artistic',
            parameters: {
                strength: { type: 'float', min: 0, max: 1, default: 0.5, step: 0.01 },
                radius: { type: 'float', min: 0, max: 1, default: 0.7, step: 0.01 }
            },
            shader: this.getVignetteShader()
        });

        // Artistic effects
        await this.registerEffect('grayscale', {
            name: 'Grayscale',
            category: 'artistic',
            parameters: {
                intensity: { type: 'float', min: 0, max: 1, default: 1, step: 0.01 }
            },
            shader: this.getGrayscaleShader()
        });

        await this.registerEffect('sepia', {
            name: 'Sepia',
            category: 'artistic',
            parameters: {
                intensity: { type: 'float', min: 0, max: 1, default: 0.8, step: 0.01 }
            },
            shader: this.getSepiaShader()
        });

        await this.registerEffect('vintage', {
            name: 'Vintage',
            category: 'artistic',
            parameters: {
                intensity: { type: 'float', min: 0, max: 1, default: 1, step: 0.01 },
                warmth: { type: 'float', min: 0, max: 1, default: 0.7, step: 0.01 }
            },
            shader: this.getVintageShader()
        });
    }

    async registerEffect(id, effectConfig) {
        try {
            const shaderModule = this.device.createShaderModule({
                code: effectConfig.shader
            });

            const computePipeline = this.device.createComputePipeline({
                layout: 'auto',
                compute: {
                    module: shaderModule,
                    entryPoint: 'main'
                }
            });

            this.effectPipelines.set(id, computePipeline);
            this.availableEffects.set(id, effectConfig);

            console.log(`✅ Registered effect: ${effectConfig.name}`);
        } catch (error) {
            console.error(`❌ Failed to register effect ${id}:`, error);
        }
    }

    async applyEffect(inputTexture, effectId, parameters = {}) {
        const pipeline = this.effectPipelines.get(effectId);
        const effectConfig = this.availableEffects.get(effectId);
        
        if (!pipeline || !effectConfig) {
            console.warn(`Effect ${effectId} not found`);
            return inputTexture;
        }

        try {
            // Create output texture
            const outputTexture = this.device.createTexture({
                size: [inputTexture.width, inputTexture.height, 1],
                format: 'rgba8unorm',
                usage: GPUTextureUsage.STORAGE_BINDING | GPUTextureUsage.TEXTURE_BINDING
            });

            // Create parameter buffer
            const paramBuffer = this.createParameterBuffer(effectConfig, parameters);

            // Create bind group
            const bindGroup = this.device.createBindGroup({
                layout: pipeline.getBindGroupLayout(0),
                entries: [
                    {
                        binding: 0,
                        resource: inputTexture.createView()
                    },
                    {
                        binding: 1,
                        resource: outputTexture.createView()
                    },
                    {
                        binding: 2,
                        resource: { buffer: paramBuffer }
                    }
                ]
            });

            // Encode and submit compute pass
            const commandEncoder = this.device.createCommandEncoder();
            const computePass = commandEncoder.beginComputePass();
            
            computePass.setPipeline(pipeline);
            computePass.setBindGroup(0, bindGroup);
            
            // Dispatch compute work groups
            const workgroupsX = Math.ceil(inputTexture.width / 8);
            const workgroupsY = Math.ceil(inputTexture.height / 8);
            computePass.dispatchWorkgroups(workgroupsX, workgroupsY);
            
            computePass.end();
            this.device.queue.submit([commandEncoder.finish()]);

            return outputTexture;
        } catch (error) {
            console.error(`Error applying effect ${effectId}:`, error);
            return inputTexture;
        }
    }

    async applyEffectChain(inputTexture, effects) {
        let currentTexture = inputTexture;
        
        for (const effect of effects) {
            if (effect.enabled !== false) {
                currentTexture = await this.applyEffect(
                    currentTexture, 
                    effect.type, 
                    effect.parameters || {}
                );
            }
        }
        
        return currentTexture;
    }

    createParameterBuffer(effectConfig, parameters) {
        // Calculate buffer size based on effect parameters
        const paramData = new Float32Array(16); // Maximum 16 floats
        let offset = 0;

        // Pack parameters into buffer
        for (const [paramName, paramConfig] of Object.entries(effectConfig.parameters)) {
            const value = parameters[paramName] !== undefined 
                ? parameters[paramName] 
                : paramConfig.default;
            
            paramData[offset] = value;
            offset++;
        }

        // Add common parameters
        paramData[offset] = Date.now() % 10000 / 10000; // Time parameter for animated effects
        
        const buffer = this.device.createBuffer({
            size: paramData.byteLength,
            usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST
        });

        this.device.queue.writeBuffer(buffer, 0, paramData);
        
        return buffer;
    }

    getAvailableEffects() {
        return Array.from(this.availableEffects.entries()).map(([id, config]) => ({
            id,
            ...config
        }));
    }

    getEffectsByCategory(category) {
        return this.getAvailableEffects().filter(effect => effect.category === category);
    }

    // Shader definitions
    getBrightnessShader() {
        return `
            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: vec4<f32>;

            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
                let coords = vec2<i32>(i32(global_id.x), i32(global_id.y));
                let dimensions = textureDimensions(inputTexture);
                
                if (coords.x >= i32(dimensions.x) || coords.y >= i32(dimensions.y)) {
                    return;
                }

                let color = textureLoad(inputTexture, coords, 0);
                let intensity = params.x;
                
                let result = vec4<f32>(
                    clamp(color.rgb + vec3<f32>(intensity), vec3<f32>(0.0), vec3<f32>(1.0)),
                    color.a
                );

                textureStore(outputTexture, coords, result);
            }
        `;
    }

    getContrastShader() {
        return `
            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: vec4<f32>;

            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
                let coords = vec2<i32>(i32(global_id.x), i32(global_id.y));
                let dimensions = textureDimensions(inputTexture);
                
                if (coords.x >= i32(dimensions.x) || coords.y >= i32(dimensions.y)) {
                    return;
                }

                let color = textureLoad(inputTexture, coords, 0);
                let intensity = params.x;
                let contrast = 1.0 + intensity;
                
                let result = vec4<f32>(
                    clamp((color.rgb - 0.5) * contrast + 0.5, vec3<f32>(0.0), vec3<f32>(1.0)),
                    color.a
                );

                textureStore(outputTexture, coords, result);
            }
        `;
    }

    getSaturationShader() {
        return `
            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: vec4<f32>;

            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
                let coords = vec2<i32>(i32(global_id.x), i32(global_id.y));
                let dimensions = textureDimensions(inputTexture);
                
                if (coords.x >= i32(dimensions.x) || coords.y >= i32(dimensions.y)) {
                    return;
                }

                let color = textureLoad(inputTexture, coords, 0);
                let intensity = params.x;
                
                let luminance = dot(color.rgb, vec3<f32>(0.299, 0.587, 0.114));
                let saturation = 1.0 + intensity;
                
                let result = vec4<f32>(
                    clamp(mix(vec3<f32>(luminance), color.rgb, saturation), vec3<f32>(0.0), vec3<f32>(1.0)),
                    color.a
                );

                textureStore(outputTexture, coords, result);
            }
        `;
    }

    getHueShader() {
        return `
            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: vec4<f32>;

            fn rgb_to_hsv(rgb: vec3<f32>) -> vec3<f32> {
                let c_max = max(max(rgb.r, rgb.g), rgb.b);
                let c_min = min(min(rgb.r, rgb.g), rgb.b);
                let delta = c_max - c_min;
                
                var h: f32;
                if (delta == 0.0) {
                    h = 0.0;
                } else if (c_max == rgb.r) {
                    h = (rgb.g - rgb.b) / delta;
                } else if (c_max == rgb.g) {
                    h = 2.0 + (rgb.b - rgb.r) / delta;
                } else {
                    h = 4.0 + (rgb.r - rgb.g) / delta;
                }
                h = h / 6.0;
                if (h < 0.0) { h = h + 1.0; }
                
                let s = select(0.0, delta / c_max, c_max != 0.0);
                let v = c_max;
                
                return vec3<f32>(h, s, v);
            }

            fn hsv_to_rgb(hsv: vec3<f32>) -> vec3<f32> {
                let c = hsv.z * hsv.y;
                let x = c * (1.0 - abs((hsv.x * 6.0) % 2.0 - 1.0));
                let m = hsv.z - c;
                
                let h6 = hsv.x * 6.0;
                var rgb: vec3<f32>;
                
                if (h6 < 1.0) {
                    rgb = vec3<f32>(c, x, 0.0);
                } else if (h6 < 2.0) {
                    rgb = vec3<f32>(x, c, 0.0);
                } else if (h6 < 3.0) {
                    rgb = vec3<f32>(0.0, c, x);
                } else if (h6 < 4.0) {
                    rgb = vec3<f32>(0.0, x, c);
                } else if (h6 < 5.0) {
                    rgb = vec3<f32>(x, 0.0, c);
                } else {
                    rgb = vec3<f32>(c, 0.0, x);
                }
                
                return rgb + vec3<f32>(m);
            }

            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
                let coords = vec2<i32>(i32(global_id.x), i32(global_id.y));
                let dimensions = textureDimensions(inputTexture);
                
                if (coords.x >= i32(dimensions.x) || coords.y >= i32(dimensions.y)) {
                    return;
                }

                let color = textureLoad(inputTexture, coords, 0);
                let shift = params.x / 360.0; // Convert degrees to normalized value
                
                var hsv = rgb_to_hsv(color.rgb);
                hsv.x = hsv.x + shift;
                if (hsv.x > 1.0) { hsv.x = hsv.x - 1.0; }
                if (hsv.x < 0.0) { hsv.x = hsv.x + 1.0; }
                
                let result = vec4<f32>(hsv_to_rgb(hsv), color.a);
                textureStore(outputTexture, coords, result);
            }
        `;
    }

    getBlurShader() {
        return `
            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: vec4<f32>;

            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
                let coords = vec2<i32>(i32(global_id.x), i32(global_id.y));
                let dimensions = textureDimensions(inputTexture);
                
                if (coords.x >= i32(dimensions.x) || coords.y >= i32(dimensions.y)) {
                    return;
                }

                let radius = i32(params.x);
                let strength = params.y;
                
                var sum = vec4<f32>(0.0);
                var weight_sum = 0.0;
                
                for (var x = -radius; x <= radius; x++) {
                    for (var y = -radius; y <= radius; y++) {
                        let sample_coords = coords + vec2<i32>(x, y);
                        
                        if (sample_coords.x >= 0 && sample_coords.x < i32(dimensions.x) &&
                            sample_coords.y >= 0 && sample_coords.y < i32(dimensions.y)) {
                            
                            let distance = sqrt(f32(x * x + y * y));
                            let weight = exp(-distance * distance / (2.0 * params.x * params.x));
                            
                            sum += textureLoad(inputTexture, sample_coords, 0) * weight;
                            weight_sum += weight;
                        }
                    }
                }
                
                let blurred = sum / weight_sum;
                let original = textureLoad(inputTexture, coords, 0);
                let result = mix(original, blurred, strength);
                
                textureStore(outputTexture, coords, result);
            }
        `;
    }

    getSharpenShader() {
        return `
            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: vec4<f32>;

            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
                let coords = vec2<i32>(i32(global_id.x), i32(global_id.y));
                let dimensions = textureDimensions(inputTexture);
                
                if (coords.x >= i32(dimensions.x) || coords.y >= i32(dimensions.y)) {
                    return;
                }

                let intensity = params.x;
                let center = textureLoad(inputTexture, coords, 0);
                
                // Sharpen kernel
                var sum = center * 5.0 * intensity;
                
                if (coords.x > 0) {
                    sum -= textureLoad(inputTexture, coords + vec2<i32>(-1, 0), 0) * intensity;
                }
                if (coords.x < i32(dimensions.x) - 1) {
                    sum -= textureLoad(inputTexture, coords + vec2<i32>(1, 0), 0) * intensity;
                }
                if (coords.y > 0) {
                    sum -= textureLoad(inputTexture, coords + vec2<i32>(0, -1), 0) * intensity;
                }
                if (coords.y < i32(dimensions.y) - 1) {
                    sum -= textureLoad(inputTexture, coords + vec2<i32>(0, 1), 0) * intensity;
                }
                
                let result = clamp(mix(center, sum, intensity), vec4<f32>(0.0), vec4<f32>(1.0));
                textureStore(outputTexture, coords, result);
            }
        `;
    }

    getVignetteShader() {
        return `
            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: vec4<f32>;

            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
                let coords = vec2<i32>(i32(global_id.x), i32(global_id.y));
                let dimensions = textureDimensions(inputTexture);
                
                if (coords.x >= i32(dimensions.x) || coords.y >= i32(dimensions.y)) {
                    return;
                }

                let color = textureLoad(inputTexture, coords, 0);
                let strength = params.x;
                let radius = params.y;
                
                let center = vec2<f32>(f32(dimensions.x) * 0.5, f32(dimensions.y) * 0.5);
                let distance = length(vec2<f32>(f32(coords.x), f32(coords.y)) - center) / length(center);
                
                let vignette = smoothstep(radius, radius + 0.3, distance);
                let darkening = 1.0 - (vignette * strength);
                
                let result = vec4<f32>(color.rgb * darkening, color.a);
                textureStore(outputTexture, coords, result);
            }
        `;
    }

    getGrayscaleShader() {
        return `
            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: vec4<f32>;

            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
                let coords = vec2<i32>(i32(global_id.x), i32(global_id.y));
                let dimensions = textureDimensions(inputTexture);
                
                if (coords.x >= i32(dimensions.x) || coords.y >= i32(dimensions.y)) {
                    return;
                }

                let color = textureLoad(inputTexture, coords, 0);
                let intensity = params.x;
                
                let luminance = dot(color.rgb, vec3<f32>(0.299, 0.587, 0.114));
                let grayscale = vec3<f32>(luminance);
                
                let result = vec4<f32>(mix(color.rgb, grayscale, intensity), color.a);
                textureStore(outputTexture, coords, result);
            }
        `;
    }

    getSepiaShader() {
        return `
            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: vec4<f32>;

            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
                let coords = vec2<i32>(i32(global_id.x), i32(global_id.y));
                let dimensions = textureDimensions(inputTexture);
                
                if (coords.x >= i32(dimensions.x) || coords.y >= i32(dimensions.y)) {
                    return;
                }

                let color = textureLoad(inputTexture, coords, 0);
                let intensity = params.x;
                
                let sepia = vec3<f32>(
                    dot(color.rgb, vec3<f32>(0.393, 0.769, 0.189)),
                    dot(color.rgb, vec3<f32>(0.349, 0.686, 0.168)),
                    dot(color.rgb, vec3<f32>(0.272, 0.534, 0.131))
                );
                
                let result = vec4<f32>(
                    clamp(mix(color.rgb, sepia, intensity), vec3<f32>(0.0), vec3<f32>(1.0)),
                    color.a
                );
                
                textureStore(outputTexture, coords, result);
            }
        `;
    }

    getVintageShader() {
        return `
            @group(0) @binding(0) var inputTexture: texture_2d<f32>;
            @group(0) @binding(1) var outputTexture: texture_storage_2d<rgba8unorm, write>;
            @group(0) @binding(2) var<uniform> params: vec4<f32>;

            @compute @workgroup_size(8, 8)
            fn main(@builtin(global_invocation_id) global_id: vec3<u32>) {
                let coords = vec2<i32>(i32(global_id.x), i32(global_id.y));
                let dimensions = textureDimensions(inputTexture);
                
                if (coords.x >= i32(dimensions.x) || coords.y >= i32(dimensions.y)) {
                    return;
                }

                let color = textureLoad(inputTexture, coords, 0);
                let intensity = params.x;
                let warmth = params.y;
                
                // Apply sepia tone
                let sepia = vec3<f32>(
                    dot(color.rgb, vec3<f32>(0.393, 0.769, 0.189)),
                    dot(color.rgb, vec3<f32>(0.349, 0.686, 0.168)),
                    dot(color.rgb, vec3<f32>(0.272, 0.534, 0.131))
                );
                
                // Add warmth
                let warm = sepia * vec3<f32>(1.0 + warmth * 0.2, 1.0, 1.0 - warmth * 0.1);
                
                // Reduce brightness slightly
                let vintage = warm * 0.9;
                
                let result = vec4<f32>(
                    clamp(mix(color.rgb, vintage, intensity), vec3<f32>(0.0), vec3<f32>(1.0)),
                    color.a
                );
                
                textureStore(outputTexture, coords, result);
            }
        `;
    }

    destroy() {
        // Clean up resources
        for (const buffer of this.effectBuffers.values()) {
            buffer.destroy();
        }
        
        this.effectBuffers.clear();
        this.effectPipelines.clear();
        this.availableEffects.clear();
    }
}
