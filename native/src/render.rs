//! The 3D renderer (port of render.js). Fills the window from scene buffers; knows no game rules.
//! It shares its shaders with the browser game: they are read straight out of shaders.js.
use std::collections::HashMap;
use std::sync::Arc;
use wgpu::util::DeviceExt;
use winit::window::Window;

pub const MAX_INSTANCES: usize = 16000;
pub const MAX_SPRITES: usize = 70000;
pub const MAX_SHIELDS: usize = 500;
pub const MAX_LIGHTS: usize = 32;
pub const INST_FLOATS: usize = 24;
pub const SPRITE_FLOATS: usize = 12;
pub const SHIELD_FLOATS: usize = 12;
pub const LIGHT_BASE: usize = 56;
const FRAME_FLOATS: usize = LIGHT_BASE + MAX_LIGHTS * 8;
const HDR: wgpu::TextureFormat = wgpu::TextureFormat::Rgba16Float;

/// what each quality level costs
pub struct Quality {
    pub level: usize,
    pub scale: f32,
    pub max_width: f32,
    samples: u32,
    bloom: u32,
    sky: u32,
    planet: u32,
    pub sprites: usize,
    pub particles: f32,
    pub shields: usize,
    pub lod_px: f64,
    pub rocks: f64,
}

pub const QUALITY: [Quality; 3] = [
    Quality { level: 0, scale: 0.75, max_width: 1280.0, samples: 1, bloom: 4, sky: 1024, planet: 1024, sprites: 16000, particles: 0.35, shields: 80, lod_px: 26.0, rocks: 0.35 },
    Quality { level: 1, scale: 0.9, max_width: 1920.0, samples: 1, bloom: 5, sky: 2048, planet: 1536, sprites: 36000, particles: 0.65, shields: 200, lod_px: 18.0, rocks: 0.65 },
    Quality { level: 2, scale: 1.0, max_width: 3840.0, samples: 4, bloom: 6, sky: 4096, planet: 2048, sprites: MAX_SPRITES, particles: 1.0, shields: MAX_SHIELDS, lod_px: 13.0, rocks: 1.0 },
];

struct Environment {
    theme: f32,
    sun: [f32; 3],
    sun_color: [f32; 3],
    planet: [f32; 4],
    atmosphere: [f32; 4],
    ring: [f32; 2],
    moon: [f32; 4],
    sky: f32,
}

/// backdrop of each environment
fn environment(name: &str) -> Environment {
    match name {
        "ringed" => Environment { theme: 1.0, sun: [-0.62, 0.55, -0.56], sun_color: [2.1, 1.9, 1.7], planet: [650.0, -1500.0, -1000.0, 520.0], atmosphere: [0.75, 0.55, 0.32, 0.06], ring: [1.28, 2.25], moon: [-600.0, -800.0, -900.0, 70.0], sky: 0.24 },
        "ember" => Environment { theme: 2.0, sun: [0.3, 0.45, -0.84], sun_color: [2.5, 1.45, 0.85], planet: [-700.0, -1200.0, 500.0, 500.0], atmosphere: [0.55, 0.17, 0.05, 0.07], ring: [0.0, 0.0], moon: [500.0, -700.0, -1200.0, 110.0], sky: 0.25 },
        "void" => Environment { theme: 3.0, sun: [-0.4, 0.68, 0.62], sun_color: [1.5, 1.75, 2.3], planet: [500.0, -1300.0, 650.0, 470.0], atmosphere: [0.45, 0.72, 1.0, 0.07], ring: [0.0, 0.0], moon: [-800.0, -1000.0, -600.0, 130.0], sky: 0.4 },
        _ => Environment { theme: 0.0, sun: [0.55, 0.62, -0.56], sun_color: [2.15, 1.9, 1.7], planet: [-560.0, -1150.0, -760.0, 450.0], atmosphere: [0.16, 0.42, 1.0, 0.1], ring: [0.0, 0.0], moon: [700.0, -900.0, -1400.0, 90.0], sky: 0.23 },
    }
}

/// the WGSL text of one of the browser game's shader constants
fn shader_source(name: &str) -> String {
    const SOURCE: &str = include_str!("../../src/shaders.js");
    let part = |name: &str| {
        let start = SOURCE.find(&format!("const {name} =")).unwrap_or_else(|| panic!("no shader {name}"));
        let open = start + SOURCE[start..].find('`').expect("shader start") + 1;
        let close = open + SOURCE[open..].find('`').expect("shader end");
        &SOURCE[open..close]
    };
    if name == "WGSL_COMMON" {
        part(name).to_string()
    } else {
        format!("{}\n{}", part("WGSL_COMMON"), part(name))
    }
}

pub struct GpuMesh {
    buffer: wgpu::Buffer,
    verts: u32,
    /// instances written this frame, INST_FLOATS each
    pub data: Vec<f32>,
    pub engines: Vec<[f32; 4]>,
    /// both wingtips and the top of the mast, where warning lights sit
    pub tips: [[f32; 3]; 3],
    offset: usize,
    draw: usize,
}

impl GpuMesh {
    pub fn count(&self) -> usize {
        self.data.len() / INST_FLOATS
    }
}

struct Targets {
    msaa: Option<wgpu::TextureView>,
    depth: wgpu::TextureView,
    scene: wgpu::TextureView,
    mips: Vec<wgpu::TextureView>,
    down: Vec<wgpu::BindGroup>,
    up: Vec<wgpu::BindGroup>,
    last: wgpu::BindGroup,
    size: (u32, u32),
}

pub struct Gpu {
    pub device: wgpu::Device,
    pub queue: wgpu::Queue,
    surface: wgpu::Surface<'static>,
    pub config: wgpu::SurfaceConfiguration,
}

impl Gpu {
    pub fn new(window: Arc<Window>) -> Result<Gpu, String> {
        let instance = wgpu::Instance::new(wgpu::InstanceDescriptor::new_without_display_handle());
        let size = window.inner_size();
        let surface = instance.create_surface(window).map_err(|e| format!("cannot draw to the window: {e}"))?;
        let adapter = pollster::block_on(instance.request_adapter(&wgpu::RequestAdapterOptions {
            power_preference: wgpu::PowerPreference::HighPerformance,
            compatible_surface: Some(&surface),
            ..Default::default()
        }))
        .map_err(|e| format!("no graphics adapter is available: {e}"))?;
        let (device, queue) = pollster::block_on(adapter.request_device(&wgpu::DeviceDescriptor::default())).map_err(|e| format!("cannot open the graphics device: {e}"))?;
        let caps = surface.get_capabilities(&adapter);
        let mut config = surface.get_default_config(&adapter, size.width.max(1), size.height.max(1)).ok_or("the window surface is not supported")?;
        // the shaders apply gamma themselves, so a plain (non-sRGB) format is wanted
        config.format = caps.formats.iter().copied().find(|f| !f.is_srgb()).unwrap_or(config.format);
        // measuring speed needs the screen not to hold frames back
        config.present_mode = if std::env::var_os("STARFALL_BENCH").is_some() { wgpu::PresentMode::AutoNoVsync } else { wgpu::PresentMode::AutoVsync };
        let config = wgpu::SurfaceConfiguration {
            usage: config.usage,
            format: config.format,
            color_space: config.color_space,
            width: config.width,
            height: config.height,
            present_mode: config.present_mode,
            desired_maximum_frame_latency: config.desired_maximum_frame_latency,
            alpha_mode: config.alpha_mode,
            view_formats: Vec::new(),
        };
        surface.configure(&device, &config);
        Ok(Gpu { device, queue, surface, config })
    }

    pub fn resize(&mut self, w: u32, h: u32) {
        if w > 0 && h > 0 && (w != self.config.width || h != self.config.height) {
            self.config.width = w;
            self.config.height = h;
            self.surface.configure(&self.device, &self.config);
        }
    }

    /// the next frame to draw into, or None if the window cannot take one right now
    pub fn frame(&mut self) -> Option<wgpu::SurfaceTexture> {
        use wgpu::CurrentSurfaceTexture as Current;
        match self.surface.get_current_texture() {
            Current::Success(t) | Current::Suboptimal(t) => Some(t),
            Current::Outdated | Current::Lost => {
                self.surface.configure(&self.device, &self.config);
                None
            }
            _ => None,
        }
    }
}

pub struct Renderer {
    pub quality: &'static Quality,
    device: wgpu::Device,
    queue: wgpu::Queue,
    pub frame_data: Vec<f32>,
    frame_buffer: wgpu::Buffer,
    textures: [wgpu::TextureView; 4],
    bakes: [wgpu::RenderPipeline; 4],
    bake_bind: wgpu::BindGroup,
    env: Environment,
    sky_pipe: wgpu::RenderPipeline,
    mesh_pipe: wgpu::RenderPipeline,
    sprite_pipe: wgpu::RenderPipeline,
    shield_pipe: wgpu::RenderPipeline,
    down_pipe: wgpu::RenderPipeline,
    up_pipe: wgpu::RenderPipeline,
    final_pipe: wgpu::RenderPipeline,
    sky_bind: wgpu::BindGroup,
    mesh_bind: wgpu::BindGroup,
    plain_bind: wgpu::BindGroup,
    clamp_sampler: wgpu::Sampler,
    targets: Option<Targets>,
    pub meshes: Vec<GpuMesh>,
    pub mesh_ids: HashMap<String, usize>,
    instance_buffer: wgpu::Buffer,
    sprite_buffer: wgpu::Buffer,
    shield_buffer: wgpu::Buffer,
    sphere_buffer: wgpu::Buffer,
    sphere_verts: u32,
    /// sprites and shield ripples written this frame
    pub sprites: Vec<f32>,
    pub shields: Vec<f32>,
    pub triangles: u64,
    pub instances: usize,
}

fn texture_entry(binding: u32) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry {
        binding,
        visibility: wgpu::ShaderStages::FRAGMENT,
        ty: wgpu::BindingType::Texture { sample_type: wgpu::TextureSampleType::Float { filterable: true }, view_dimension: wgpu::TextureViewDimension::D2, multisampled: false },
        count: None,
    }
}
fn sampler_entry(binding: u32) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry { binding, visibility: wgpu::ShaderStages::FRAGMENT, ty: wgpu::BindingType::Sampler(wgpu::SamplerBindingType::Filtering), count: None }
}
fn uniform_entry(visibility: wgpu::ShaderStages) -> wgpu::BindGroupLayoutEntry {
    wgpu::BindGroupLayoutEntry { binding: 0, visibility, ty: wgpu::BindingType::Buffer { ty: wgpu::BufferBindingType::Uniform, has_dynamic_offset: false, min_binding_size: None }, count: None }
}

struct PipeSpec<'a> {
    module: &'a wgpu::ShaderModule,
    layout: &'a wgpu::BindGroupLayout,
    vs: &'a str,
    fs: &'a str,
    buffers: &'a [Option<wgpu::VertexBufferLayout<'a>>],
    depth_write: bool,
    depth_compare: wgpu::CompareFunction,
    blend: Option<wgpu::BlendState>,
    samples: u32,
}

fn pipeline(device: &wgpu::Device, s: PipeSpec) -> wgpu::RenderPipeline {
    let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(s.layout)], immediate_size: 0 });
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: None,
        layout: Some(&layout),
        vertex: wgpu::VertexState { module: s.module, entry_point: Some(s.vs), compilation_options: Default::default(), buffers: s.buffers },
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: Some(wgpu::DepthStencilState {
            format: wgpu::TextureFormat::Depth24Plus,
            depth_write_enabled: Some(s.depth_write),
            depth_compare: Some(s.depth_compare),
            stencil: Default::default(),
            bias: Default::default(),
        }),
        multisample: wgpu::MultisampleState { count: s.samples, ..Default::default() },
        fragment: Some(wgpu::FragmentState {
            module: s.module,
            entry_point: Some(s.fs),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState { format: HDR, blend: s.blend, write_mask: wgpu::ColorWrites::ALL })],
        }),
        multiview_mask: None,
        cache: None,
    })
}

/// a full-screen pass with an automatic layout
fn post_pipeline(device: &wgpu::Device, module: &wgpu::ShaderModule, entry: &str, format: wgpu::TextureFormat, blend: Option<wgpu::BlendState>) -> wgpu::RenderPipeline {
    device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
        label: None,
        layout: None,
        vertex: wgpu::VertexState { module, entry_point: Some("fullscreen"), compilation_options: Default::default(), buffers: &[] },
        primitive: wgpu::PrimitiveState::default(),
        depth_stencil: None,
        multisample: Default::default(),
        fragment: Some(wgpu::FragmentState {
            module,
            entry_point: Some(entry),
            compilation_options: Default::default(),
            targets: &[Some(wgpu::ColorTargetState { format, blend, write_mask: wgpu::ColorWrites::ALL })],
        }),
        multiview_mask: None,
        cache: None,
    })
}

fn attributes(list: &[(u32, u64, u32)]) -> Vec<wgpu::VertexAttribute> {
    list.iter()
        .map(|&(location, offset, n)| wgpu::VertexAttribute {
            shader_location: location,
            offset: offset * 4,
            format: match n {
                1 => wgpu::VertexFormat::Float32,
                3 => wgpu::VertexFormat::Float32x3,
                _ => wgpu::VertexFormat::Float32x4,
            },
        })
        .collect()
}

fn pass<'a>(enc: &'a mut wgpu::CommandEncoder, view: &'a wgpu::TextureView, load: wgpu::LoadOp<wgpu::Color>) -> wgpu::RenderPass<'a> {
    enc.begin_render_pass(&wgpu::RenderPassDescriptor {
        label: None,
        color_attachments: &[Some(wgpu::RenderPassColorAttachment { view, depth_slice: None, resolve_target: None, ops: wgpu::Operations { load, store: wgpu::StoreOp::Store } })],
        depth_stencil_attachment: None,
        timestamp_writes: None,
        occlusion_query_set: None,
        multiview_mask: None,
    })
}

impl Renderer {
    pub fn new(gpu: &Gpu, quality: usize) -> Renderer {
        let q = &QUALITY[quality.min(2)];
        let device = gpu.device.clone();
        let queue = gpu.queue.clone();
        let samples = q.samples;
        let buffer = |size: usize, usage: wgpu::BufferUsages| device.create_buffer(&wgpu::BufferDescriptor { label: None, size: size as u64, usage: usage | wgpu::BufferUsages::COPY_DST, mapped_at_creation: false });
        let module = |name: &str| device.create_shader_module(wgpu::ShaderModuleDescriptor { label: Some(name), source: wgpu::ShaderSource::Wgsl(shader_source(name).into()) });
        let sampler = device.create_sampler(&wgpu::SamplerDescriptor { mag_filter: wgpu::FilterMode::Linear, min_filter: wgpu::FilterMode::Linear, address_mode_u: wgpu::AddressMode::Repeat, ..Default::default() });
        let clamp_sampler = device.create_sampler(&wgpu::SamplerDescriptor { mag_filter: wgpu::FilterMode::Linear, min_filter: wgpu::FilterMode::Linear, ..Default::default() });

        let frame_buffer = buffer(FRAME_FLOATS * 4, wgpu::BufferUsages::UNIFORM);
        let texture = |w: u32, h: u32, format| {
            device
                .create_texture(&wgpu::TextureDescriptor {
                    label: None,
                    size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
                    mip_level_count: 1,
                    sample_count: 1,
                    dimension: wgpu::TextureDimension::D2,
                    format,
                    usage: wgpu::TextureUsages::TEXTURE_BINDING | wgpu::TextureUsages::RENDER_ATTACHMENT,
                    view_formats: &[],
                })
                .create_view(&Default::default())
        };
        let rgba = wgpu::TextureFormat::Rgba8Unorm;
        let textures = [texture(q.sky, q.sky / 2, HDR), texture(64, 32, HDR), texture(q.planet, q.planet / 2, rgba), texture(q.planet, q.planet / 2, rgba)];

        let bake_module = module("WGSL_BAKE");
        let bake_layout = device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor { label: None, entries: &[uniform_entry(wgpu::ShaderStages::FRAGMENT)] });
        let bake_pipe = |entry: &str, format| {
            let layout = device.create_pipeline_layout(&wgpu::PipelineLayoutDescriptor { label: None, bind_group_layouts: &[Some(&bake_layout)], immediate_size: 0 });
            device.create_render_pipeline(&wgpu::RenderPipelineDescriptor {
                label: None,
                layout: Some(&layout),
                vertex: wgpu::VertexState { module: &bake_module, entry_point: Some("fullscreen"), compilation_options: Default::default(), buffers: &[] },
                primitive: Default::default(),
                depth_stencil: None,
                multisample: Default::default(),
                fragment: Some(wgpu::FragmentState { module: &bake_module, entry_point: Some(entry), compilation_options: Default::default(), targets: &[Some(wgpu::ColorTargetState { format, blend: None, write_mask: wgpu::ColorWrites::ALL })] }),
                multiview_mask: None,
                cache: None,
            })
        };
        let bakes = [bake_pipe("sky", HDR), bake_pipe("sky", HDR), bake_pipe("surface", rgba), bake_pipe("clouds", rgba)];
        let uniform = wgpu::BindGroupEntry { binding: 0, resource: frame_buffer.as_entire_binding() };
        let bake_bind = device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout: &bake_layout, entries: std::slice::from_ref(&uniform) });

        let both = wgpu::ShaderStages::VERTEX_FRAGMENT;
        let layout = |entries: &[wgpu::BindGroupLayoutEntry]| device.create_bind_group_layout(&wgpu::BindGroupLayoutDescriptor { label: None, entries });
        let sky_layout = layout(&[uniform_entry(both), texture_entry(1), sampler_entry(2), texture_entry(3), texture_entry(4)]);
        let mesh_layout = layout(&[uniform_entry(both), texture_entry(1), sampler_entry(2), texture_entry(3)]);
        let plain_layout = layout(&[uniform_entry(both)]);
        let view_entry = |binding, v| wgpu::BindGroupEntry { binding, resource: wgpu::BindingResource::TextureView(v) };
        let sampler_binding = wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::Sampler(&sampler) };
        let bind = |layout, entries: &[wgpu::BindGroupEntry]| device.create_bind_group(&wgpu::BindGroupDescriptor { label: None, layout, entries });
        let sky_bind = bind(&sky_layout, &[uniform.clone(), view_entry(1, &textures[0]), sampler_binding.clone(), view_entry(3, &textures[2]), view_entry(4, &textures[3])]);
        let mesh_bind = bind(&mesh_layout, &[uniform.clone(), view_entry(1, &textures[0]), sampler_binding.clone(), view_entry(3, &textures[1])]);
        let plain_bind = bind(&plain_layout, std::slice::from_ref(&uniform));

        let additive = wgpu::BlendState {
            color: wgpu::BlendComponent { src_factor: wgpu::BlendFactor::One, dst_factor: wgpu::BlendFactor::One, operation: wgpu::BlendOperation::Add },
            alpha: wgpu::BlendComponent { src_factor: wgpu::BlendFactor::One, dst_factor: wgpu::BlendFactor::One, operation: wgpu::BlendOperation::Add },
        };
        let less = wgpu::CompareFunction::Less;
        let sky_pipe = pipeline(&device, PipeSpec { module: &module("WGSL_SKY"), layout: &sky_layout, vs: "fullscreen", fs: "sky", buffers: &[], depth_write: false, depth_compare: wgpu::CompareFunction::Always, blend: None, samples });
        let vertex = attributes(&[(0, 0, 3), (1, 3, 3), (2, 6, 1)]);
        let instance = attributes(&[(3, 0, 4), (4, 4, 4), (5, 8, 4), (6, 12, 4), (7, 16, 4), (8, 20, 4)]);
        let buffers = |stride: usize, step_mode, attributes| Some(wgpu::VertexBufferLayout { array_stride: stride as u64 * 4, step_mode, attributes });
        use wgpu::VertexStepMode::{Instance, Vertex};
        let mesh_pipe = pipeline(&device, PipeSpec { module: &module("WGSL_MESH"), layout: &mesh_layout, vs: "vs", fs: "fs", buffers: &[buffers(7, Vertex, &vertex), buffers(INST_FLOATS, Instance, &instance)], depth_write: true, depth_compare: less, blend: None, samples });
        let sprite = attributes(&[(0, 0, 4), (1, 4, 4), (2, 8, 4)]);
        let sprite_pipe = pipeline(&device, PipeSpec { module: &module("WGSL_SPRITE"), layout: &plain_layout, vs: "vs", fs: "fs", buffers: &[buffers(SPRITE_FLOATS, Instance, &sprite)], depth_write: false, depth_compare: less, blend: Some(additive), samples });
        let ball = attributes(&[(0, 0, 3)]);
        let ripple = attributes(&[(1, 0, 4), (2, 4, 4), (3, 8, 4)]);
        let shield_pipe = pipeline(&device, PipeSpec { module: &module("WGSL_SHIELD"), layout: &plain_layout, vs: "vs", fs: "fs", buffers: &[buffers(3, Vertex, &ball), buffers(SHIELD_FLOATS, Instance, &ripple)], depth_write: false, depth_compare: less, blend: Some(additive), samples });

        let post = module("WGSL_POST");
        let down_pipe = post_pipeline(&device, &post, "down", HDR, None);
        let up_pipe = post_pipeline(&device, &post, "up", HDR, Some(additive));
        let final_pipe = post_pipeline(&device, &post, "final_", gpu.config.format, None);

        let sphere = crate::meshes::sphere();
        let sphere_buffer = device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: None, contents: bytemuck::cast_slice(&sphere), usage: wgpu::BufferUsages::VERTEX });

        Renderer {
            quality: q,
            frame_data: vec![0.0; FRAME_FLOATS],
            instance_buffer: buffer(MAX_INSTANCES * INST_FLOATS * 4, wgpu::BufferUsages::VERTEX),
            sprite_buffer: buffer(MAX_SPRITES * SPRITE_FLOATS * 4, wgpu::BufferUsages::VERTEX),
            shield_buffer: buffer(MAX_SHIELDS * SHIELD_FLOATS * 4, wgpu::BufferUsages::VERTEX),
            sphere_verts: (sphere.len() / 3) as u32,
            sphere_buffer,
            sprites: Vec::new(),
            shields: Vec::new(),
            meshes: Vec::new(),
            mesh_ids: HashMap::new(),
            targets: None,
            triangles: 0,
            instances: 0,
            env: environment("azure"),
            frame_buffer,
            textures,
            bakes,
            bake_bind,
            sky_pipe,
            mesh_pipe,
            sprite_pipe,
            shield_pipe,
            down_pipe,
            up_pipe,
            final_pipe,
            sky_bind,
            mesh_bind,
            plain_bind,
            clamp_sampler,
            device,
            queue,
        }
    }

    pub fn add_mesh(&mut self, name: &str, data: &[f32], engines: Vec<[f32; 4]>) {
        let buffer = self.device.create_buffer_init(&wgpu::util::BufferInitDescriptor { label: Some(name), contents: bytemuck::cast_slice(data), usage: wgpu::BufferUsages::VERTEX });
        let mut tips = [[0.0f32; 3]; 3];
        for (i, v) in data.chunks_exact(7).enumerate() {
            let p = [v[0], v[1], v[2]];
            if i == 0 {
                tips = [p; 3];
            }
            if p[2] < tips[0][2] {
                tips[0] = p;
            }
            if p[2] > tips[1][2] {
                tips[1] = p;
            }
            if p[1] > tips[2][1] {
                tips[2] = p;
            }
        }
        let mesh = GpuMesh { buffer, verts: (data.len() / 7) as u32, data: Vec::new(), engines, tips, offset: 0, draw: 0 };
        match self.mesh_ids.get(name) {
            Some(&i) => self.meshes[i] = mesh,
            None => {
                self.mesh_ids.insert(name.to_string(), self.meshes.len());
                self.meshes.push(mesh);
            }
        }
    }
    pub fn mesh(&self, name: &str) -> Option<usize> {
        self.mesh_ids.get(name).copied()
    }

    fn write_environment(&mut self) {
        let e = &self.env;
        let l = (e.sun[0] * e.sun[0] + e.sun[1] * e.sun[1] + e.sun[2] * e.sun[2]).sqrt();
        let block = [
            e.sun[0] / l, e.sun[1] / l, e.sun[2] / l, e.theme,
            e.sun_color[0], e.sun_color[1], e.sun_color[2], self.quality.level as f32,
            e.planet[0], e.planet[1], e.planet[2], e.planet[3],
            e.atmosphere[0], e.atmosphere[1], e.atmosphere[2], e.atmosphere[3],
            e.ring[0], e.ring[1], e.sky, 0.0,
            e.moon[0], e.moon[1], e.moon[2], e.moon[3],
        ];
        self.frame_data[32..32 + block.len()].copy_from_slice(&block);
    }

    /// paint the sky, planet and cloud textures of an environment
    pub fn set_environment(&mut self, name: &str) {
        self.env = environment(name);
        self.write_environment();
        self.queue.write_buffer(&self.frame_buffer, 0, bytemuck::cast_slice(&self.frame_data));
        for (texture, pipe) in self.textures.iter().zip(&self.bakes) {
            // one texture per submit keeps weak graphics chips responsive
            let mut enc = self.device.create_command_encoder(&Default::default());
            {
                let mut p = pass(&mut enc, texture, wgpu::LoadOp::Clear(wgpu::Color::BLACK));
                p.set_pipeline(pipe);
                p.set_bind_group(0, &self.bake_bind, &[]);
                p.draw(0..3, 0..1);
            }
            self.queue.submit([enc.finish()]);
        }
    }

    fn resize(&mut self, w: u32, h: u32) {
        if self.targets.as_ref().is_some_and(|t| t.size == (w, h)) {
            return;
        }
        let samples = self.quality.samples;
        let texture = |w: u32, h: u32, format, usage, count| {
            self.device
                .create_texture(&wgpu::TextureDescriptor {
                    label: None,
                    size: wgpu::Extent3d { width: w, height: h, depth_or_array_layers: 1 },
                    mip_level_count: 1,
                    sample_count: count,
                    dimension: wgpu::TextureDimension::D2,
                    format,
                    usage,
                    view_formats: &[],
                })
                .create_view(&Default::default())
        };
        let rt = wgpu::TextureUsages::RENDER_ATTACHMENT;
        let tb = wgpu::TextureUsages::TEXTURE_BINDING;
        let msaa = (samples > 1).then(|| texture(w, h, HDR, rt, samples));
        let depth = texture(w, h, wgpu::TextureFormat::Depth24Plus, rt, samples);
        let scene = texture(w, h, HDR, rt | tb, 1);
        let mips: Vec<wgpu::TextureView> = (1..=self.quality.bloom).map(|i| texture((w >> i).max(1), (h >> i).max(1), HDR, rt | tb, 1)).collect();
        let group = |pipe: &wgpu::RenderPipeline, src: &wgpu::TextureView| {
            self.device.create_bind_group(&wgpu::BindGroupDescriptor {
                label: None,
                layout: &pipe.get_bind_group_layout(0),
                entries: &[
                    wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(src) },
                    wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::Sampler(&self.clamp_sampler) },
                ],
            })
        };
        let down = (0..mips.len()).map(|i| group(&self.down_pipe, if i > 0 { &mips[i - 1] } else { &scene })).collect();
        let up = mips.iter().skip(1).map(|m| group(&self.up_pipe, m)).collect();
        let last = self.device.create_bind_group(&wgpu::BindGroupDescriptor {
            label: None,
            layout: &self.final_pipe.get_bind_group_layout(0),
            entries: &[
                wgpu::BindGroupEntry { binding: 0, resource: self.frame_buffer.as_entire_binding() },
                wgpu::BindGroupEntry { binding: 1, resource: wgpu::BindingResource::TextureView(&scene) },
                wgpu::BindGroupEntry { binding: 2, resource: wgpu::BindingResource::Sampler(&self.clamp_sampler) },
                wgpu::BindGroupEntry { binding: 3, resource: wgpu::BindingResource::TextureView(&mips[0]) },
            ],
        });
        self.targets = Some(Targets { msaa, depth, scene, mips, down, up, last, size: (w, h) });
    }

    /// empty the per-frame buffers before the scene is built
    pub fn begin(&mut self) {
        for m in &mut self.meshes {
            m.data.clear();
        }
        self.sprites.clear();
        self.shields.clear();
    }

    /// draw the scene at `size` pixels, stretched onto `target`
    pub fn draw(&mut self, target: &wgpu::TextureView, size: (u32, u32)) {
        self.resize(size.0.max(2), size.1.max(2));
        self.write_environment();
        self.queue.write_buffer(&self.frame_buffer, 0, bytemuck::cast_slice(&self.frame_data));
        let mut offset = 0;
        self.triangles = 0;
        for m in &mut self.meshes {
            m.offset = offset;
            m.draw = m.count().min(MAX_INSTANCES - offset);
            if m.draw > 0 {
                self.queue.write_buffer(&self.instance_buffer, (offset * INST_FLOATS * 4) as u64, bytemuck::cast_slice(&m.data[..m.draw * INST_FLOATS]));
            }
            offset += m.draw;
            self.triangles += (m.draw as u64 * m.verts as u64) / 3;
        }
        self.instances = offset;
        let sprites = (self.sprites.len() / SPRITE_FLOATS).min(self.quality.sprites);
        let shields = (self.shields.len() / SHIELD_FLOATS).min(self.quality.shields);
        if sprites > 0 {
            self.queue.write_buffer(&self.sprite_buffer, 0, bytemuck::cast_slice(&self.sprites[..sprites * SPRITE_FLOATS]));
        }
        if shields > 0 {
            self.queue.write_buffer(&self.shield_buffer, 0, bytemuck::cast_slice(&self.shields[..shields * SHIELD_FLOATS]));
        }

        let Some(t) = &self.targets else { return };
        let mut enc = self.device.create_command_encoder(&Default::default());
        {
            let (view, resolve, store) = match &t.msaa {
                Some(msaa) => (msaa, Some(&t.scene), wgpu::StoreOp::Discard),
                None => (&t.scene, None, wgpu::StoreOp::Store),
            };
            let mut p = enc.begin_render_pass(&wgpu::RenderPassDescriptor {
                label: None,
                color_attachments: &[Some(wgpu::RenderPassColorAttachment { view, depth_slice: None, resolve_target: resolve, ops: wgpu::Operations { load: wgpu::LoadOp::Clear(wgpu::Color::BLACK), store } })],
                depth_stencil_attachment: Some(wgpu::RenderPassDepthStencilAttachment { view: &t.depth, depth_ops: Some(wgpu::Operations { load: wgpu::LoadOp::Clear(1.0), store: wgpu::StoreOp::Discard }), stencil_ops: None }),
                timestamp_writes: None,
                occlusion_query_set: None,
                multiview_mask: None,
            });
            p.set_pipeline(&self.sky_pipe);
            p.set_bind_group(0, &self.sky_bind, &[]);
            p.draw(0..3, 0..1);
            p.set_pipeline(&self.mesh_pipe);
            p.set_bind_group(0, &self.mesh_bind, &[]);
            for m in &self.meshes {
                if m.draw == 0 {
                    continue;
                }
                p.set_vertex_buffer(0, m.buffer.slice(..));
                p.set_vertex_buffer(1, self.instance_buffer.slice((m.offset * INST_FLOATS * 4) as u64..));
                p.draw(0..m.verts, 0..m.draw as u32);
            }
            p.set_bind_group(0, &self.plain_bind, &[]);
            if shields > 0 {
                p.set_pipeline(&self.shield_pipe);
                p.set_vertex_buffer(0, self.sphere_buffer.slice(..));
                p.set_vertex_buffer(1, self.shield_buffer.slice(..));
                p.draw(0..self.sphere_verts, 0..shields as u32);
            }
            if sprites > 0 {
                p.set_pipeline(&self.sprite_pipe);
                p.set_vertex_buffer(0, self.sprite_buffer.slice(..));
                p.draw(0..6, 0..sprites as u32);
            }
        }
        let full = |enc: &mut wgpu::CommandEncoder, view: &wgpu::TextureView, pipe: &wgpu::RenderPipeline, group: &wgpu::BindGroup, load| {
            let mut p = pass(enc, view, load);
            p.set_pipeline(pipe);
            p.set_bind_group(0, group, &[]);
            p.draw(0..3, 0..1);
        };
        let clear = wgpu::LoadOp::Clear(wgpu::Color::BLACK);
        for i in 0..t.mips.len() {
            full(&mut enc, &t.mips[i], &self.down_pipe, &t.down[i], clear);
        }
        for i in (0..t.mips.len().saturating_sub(1)).rev() {
            full(&mut enc, &t.mips[i], &self.up_pipe, &t.up[i], wgpu::LoadOp::Load);
        }
        full(&mut enc, target, &self.final_pipe, &t.last, clear);
        self.queue.submit([enc.finish()]);
    }
}
