//! Structure meshes, one variant per faction, replayed from the shapes written in structures.js.
use crate::meshes::{models, Builder, Mesh};

pub const STRUCTURE_MODELS: [&str; 20] = [
    "nexus", "nexusring", "extractor", "siphon", "shipyard", "salvage", "reactor", "lab", "forge", "bay", "battery", "battery_head",
    "pylon", "disruptor", "drydock", "pdturret", "pdturret_head", "bastion", "bastion_head", "market",
];

pub fn build(name: &str, faction: &str, detail: bool) -> Mesh {
    let mut m = Builder::new(detail, if detail { 0.0 } else { 1.4 });
    let mut scale = 1.0;
    if let Some(model) = models().structures.get(&format!("{name}_{faction}")) {
        m.replay(&model.ops);
        scale = model.scale;
    }
    let mut mesh = m.done();
    for v in mesh.data.chunks_mut(7) {
        v[0] *= scale;
        v[1] *= scale;
        v[2] *= scale;
    }
    mesh.engines.clear();
    mesh
}
