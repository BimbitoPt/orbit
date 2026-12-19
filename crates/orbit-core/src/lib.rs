use serde::Serialize;

#[derive(Serialize)]
pub struct OrbitState {
    pub active_projects: Vec<&'static str>,
    pub agents_running: u8,
    pub decisions_waiting: u8,
    pub stage: u8,
    pub starter_hero: &'static str,
}

impl Default for OrbitState {
    fn default() -> Self {
        Self {
            active_projects: vec!["Recalft", "M Studio", "PONTEA"],
            agents_running: 2,
            decisions_waiting: 1,
            stage: 1,
            starter_hero: "Nebula Ranger",
        }
    }
}
