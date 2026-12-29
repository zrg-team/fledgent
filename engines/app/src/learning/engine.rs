//! The Python engine that drafts skills. It gets no keys and no way to the project.
use crate::{
    clients::profile::python,
    fault,
    fault::{from_code, Fault, Res},
    home::World,
    paths::{dirname, join},
    programs::{run, Job},
    types::Agent,
};
use fledgent_js as js;
use serde_json::Value;
use std::time::Duration;

pub fn file(world: &World) -> String {
    join(&[&dirname(&world.app), "engine.pyz"])
}
pub fn arguments(world: &World) -> Vec<String> {
    ["-IB", "-X", "utf8", &file(world)].map(str::to_owned).to_vec()
}
pub fn execute(world: &World, a: &Agent, request: &Value) -> Res<Value> {
    const NAMES: [&str; 8] =
        ["SYSTEMROOT", "WINDIR", "LOCALAPPDATA", "TEMP", "TMP", "TMPDIR", "LANG", "LC_ALL"];
    let known = NAMES.iter().filter_map(|name| Some((*name, world.var(name)?)));
    let all = [("SKILLOPT_SLEEP_WORKERS", "1")].into_iter().chain(known);
    let (python, args) = (python(world, &a.root)?, arguments(world));
    let input = js::text(request);
    let mut job = Job::new(&python, &args, Duration::from_secs(25));
    job.env = Some(all.map(|(k, v)| (k.to_owned(), v.to_owned())).collect());
    (job.dir, job.input, job.most) = (Some(&*world.data), input.as_bytes(), 1 << 20);
    let said = run(job)?;
    if !said.ok() {
        let last = js::trim(&said.errors).lines().last().unwrap_or_default();
        return Err(fault!("engineFailed", detail = js::cut(last, 180)));
    }
    let out = js::parse(&said.out)?;
    if js::truthy(out.get("error")) {
        let params = out["params"].as_object().cloned();
        return Err(Fault(from_code(&js::name(out.get("error")), params)));
    }
    Ok(out)
}
