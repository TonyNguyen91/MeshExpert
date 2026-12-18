// Mesh -> solid on analytic faces (STL -> STEP): the Untessellator fitter of SolidCraft's feature-mesh-fit
// (MIT, see LICENSES-BREP.txt) paints the mesh into face groups and fits each a plane, cylinder, cone, sphere or
// torus; the kernel builds the solid from those faces. Faces no surface holds stay the mesh's planar facets.
// With "groups" the face groups are the caller's (hand-made regions, each with a kind or "auto").
use serde_json::{Value, json};
use solidcraft_feature_mesh_fit::untessellator as un;
use solidcraft_kernel as k;
use solidcraft_kernel::api::faces;
use un::brep::{Brep, EdgeCurve, FaceSurface, Frame};
use un::surface::Kind;

fn kind_name(x: Kind) -> &'static str {
    match x { Kind::Plane => "plane", Kind::Cylinder => "cyl", Kind::Cone => "cone", Kind::Sphere => "sphere", Kind::Torus => "torus" }
}
fn kind_of(s: &str) -> Option<Kind> {
    match s { "plane" => Some(Kind::Plane), "cyl" => Some(Kind::Cylinder), "cone" => Some(Kind::Cone), "sphere" => Some(Kind::Sphere), "torus" => Some(Kind::Torus), _ => None }
}
fn worst(tris: &[usize], mesh: &un::mesh::Mesh, s: &un::surface::Surface) -> f64 {
    let mut w = 0.0f64;
    for &t in tris { for c in 0..3 { w = w.max(s.distance(mesh.corner(t, c)).abs()); } }
    w
}
// the caller's groups: [{tris: [..], kind: "auto" | "plane" | "cyl" | "cone" | "sphere" | "torus" | "free"}]
fn painted_of(mesh: &un::mesh::Mesh, gs: &[Value]) -> un::paint::Painted {
    let n = mesh.count;
    let mut owner = vec![-1i64; n];
    let mut groups = Vec::new();
    for g in gs {
        let mut tris: Vec<usize> = g["tris"].as_array().map(|a| a.iter().filter_map(Value::as_u64).map(|t| t as usize).collect()).unwrap_or_default();
        tris.retain(|&t| t < n && owner[t] < 0 && !mesh.degenerate[t]);
        tris.sort_unstable();
        tris.dedup();
        if tris.is_empty() { continue; }
        let want = g["kind"].as_str().unwrap_or("auto");
        let kind = if want == "free" { None } else if let Some(x) = kind_of(want) { Some(x) } else { un::paint::type_final_group(&tris, mesh, None).0 };
        let fit = kind.and_then(|x| un::fit::fit_region_as(x, &tris, mesh));
        let dev = fit.map_or(f64::NAN, |f| worst(&tris, mesh, &f.surface));
        let id = groups.len();
        for &t in &tris { owner[t] = id as i64; }
        groups.push(un::paint::Group { id, tris, painted: kind, kind: if fit.is_some() { kind } else { None }, fit, max_deviation: dev, typed_by: "hand", supergroup: None, freeform: None });
    }
    // neighbours on one surface are one face
    let (groups, _) = un::supergroup::join_neighbours(mesh, groups, &mut owner, &un::watch::Watch::none());
    let unpainted = owner.iter().filter(|o| **o < 0).count();
    un::paint::Painted { groups, owner, unpainted, ..Default::default() }
}
fn frame(f: &Frame) -> faces::Frame { faces::Frame { origin: f.origin, axis: f.axis, ref_dir: f.ref_dir } }
// the fitter's body as the kernel's faces
fn solid(b: &Brep) -> faces::Solid {
    let edges = b.edges.iter().map(|x| faces::Edge {
        start: x.start,
        end: x.end,
        curve: match &x.curve {
            EdgeCurve::Line { origin, dir, length } => faces::Curve::Line { origin: *origin, dir: *dir, length: *length },
            EdgeCurve::Circle { frame: f, radius } => faces::Curve::Circle { frame: frame(f), radius: *radius },
            EdgeCurve::BSpline { degree, control, knots } => faces::Curve::BSpline { degree: *degree, control: control.clone(), knots: knots.clone() },
        },
    }).collect();
    let fs = b.faces.iter().map(|f| faces::Face {
        surface: match &f.surface {
            FaceSurface::Plane { frame: fr } => faces::Surface::Plane { frame: frame(fr) },
            FaceSurface::Cylinder { frame: fr, radius } => faces::Surface::Cylinder { frame: frame(fr), radius: *radius },
            FaceSurface::Cone { frame: fr, radius, half_angle } => faces::Surface::Cone { frame: frame(fr), radius: *radius, half_angle: *half_angle },
            FaceSurface::Sphere { frame: fr, radius } => faces::Surface::Sphere { frame: frame(fr), radius: *radius },
            FaceSurface::Torus { frame: fr, major, minor } => faces::Surface::Torus { frame: frame(fr), major: *major, minor: *minor },
        },
        same_sense: f.same_sense,
        loops: f.loops.clone(),
    }).collect();
    faces::Solid { tolerance: b.tolerance, vertices: b.vertices.clone(), edges, faces: fs }
}

// {pos: [x, y, z, ...] per vertex, tri: [a, b, c, ...], tol: mm, groups?: [...]} -> the solid, and what each face
// group became: {owner (group of each triangle, -1 none), groups [{kind, dev, kept, n}], tol, surface, facet, maxDev}
pub fn reconstruct(cmd: &Value) -> Result<(k::Body, Value), String> {
    let p = cmd["pos"].as_array().ok_or("pos")?;
    let t = cmd["tri"].as_array().ok_or("tri")?;
    let tol = cmd["tol"].as_f64().unwrap_or(0.01);
    if !(tol.is_finite() && tol > 0.0) { return Err("the tolerance must be a positive length".into()); }
    let pos: Vec<f64> = p.iter().map(|v| v.as_f64().unwrap_or(f64::NAN)).collect();
    let mut flat = Vec::with_capacity(t.len() * 3);
    for i in t {
        let i = i.as_u64().ok_or("tri")? as usize;
        if 3 * i + 2 >= pos.len() { return Err(format!("a triangle names vertex {i}, past the mesh's {}", pos.len() / 3)); }
        let v = &pos[3 * i..3 * i + 3];
        if !v.iter().all(|c| c.is_finite()) { return Err("the mesh has a vertex that is not a finite point".into()); }
        flat.extend_from_slice(v);
    }
    if flat.is_empty() { return Err("the mesh has no triangles".into()); }
    let mut mesh = un::mesh::Mesh::new(flat)?;
    if !(mesh.diagonal.is_finite() && mesh.diagonal > 0.0) { return Err("the mesh has no extent".into()); }
    mesh.set_tolerance(tol.min(un::deviation::MAX_TOL * mesh.diagonal))?;
    mesh.freeform = un::freeform::FreeformKinds::NONE;
    let painted = match cmd.get("groups").and_then(Value::as_array) {
        Some(gs) => painted_of(&mesh, gs),
        None => un::paint::auto_paint(&mesh, &mut |_, _| {}),
    };
    // faces the kernel leaves out (a loop with no area on its surface, a face around a surface of revolution with
    // one bound) would leave the solid open: those groups become the mesh's facets and the solid is built again
    let mut painted = painted;
    let (mut demoted, mut rounds, mut wide) = (0usize, 0usize, false);
    let (body, brep) = loop {
        let brep = un::brep::build(&mesh, &painted)?;
        if brep.bodies != 1 { return Err(format!("the mesh is {} separate bodies: one is rebuilt at a time", brep.bodies)); }
        match k::solid_from_faces_or_bad(&solid(&brep)) {
            Ok(b) => break (b, brep),
            Err((err, bad)) => {
                rounds += 1;
                let surfs: Vec<un::surface::Surface> = bad.iter().filter_map(|&f| brep.faces.get(f).and_then(|x| x.fit)).collect();
                let mut n = 0;
                for g in painted.groups.iter_mut() {
                    let hit = match g.fit { Some(f) => if surfs.is_empty() { !wide && f.surface.kind() != Kind::Plane } else { surfs.contains(&f.surface) }, None => false };
                    if hit { g.kind = None; g.fit = None; n += 1; }
                }
                if surfs.is_empty() { wide = true; }
                if n == 0 || rounds > 8 { return Err(err.to_string()); }
                demoted += n;
            }
        }
    };
    let mut max_dev = 0.0f64;
    let groups: Vec<Value> = painted.groups.iter().map(|g| {
        let kept = g.fit.is_some_and(|f| brep.faces.iter().any(|x| x.fit == Some(f.surface)));
        let kind = if kept { g.fit.map_or("free", |f| kind_name(f.surface.kind())) } else { "free" };
        let dev = if kept && g.max_deviation.is_finite() { g.max_deviation } else { 0.0 };
        max_dev = max_dev.max(dev);
        json!({"kind": kind, "dev": dev, "kept": kept, "n": g.tris.len()})
    }).collect();
    let info = json!({
        "owner": painted.owner, "groups": groups, "tol": mesh.exact(),
        "surface": brep.surface_faces(), "facet": brep.facet_faces(), "maxDev": max_dev, "demoted": demoted, "rounds": rounds,
    });
    Ok((body, info))
}
