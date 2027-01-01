use std::error::Error;
use std::sync::Arc;
use std::time::Instant;

use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, GetSkillRequestParams, GetSkillResult,
    Implementation, ListResourceTemplatesResult, ListResourcesResult, ListSkillsResult,
    ListToolsResult, PaginatedRequestParams, ProgressNotificationParam, ReadResourceRequestParams,
    ReadResourceResponse, ReadResourceResult, Resource, ResourceContents, ServerCapabilities,
    ServerConfig, Skill, SkillFrontmatter, SkillResource, SkillResources, ToolAnnotations,
};
use rmcp::service::{RequestContext, ServerInitializeError};
use rmcp::{ErrorData, RoleServer, ServerHandler, ServiceExt};
use serde_json::{Map, Value};

use crate::tools::{self, Effect, TOOLS, Tool};
use crate::{Host, SKILL, presence};

const INSTRUCTIONS: &str = include_str!("instructions.md");
const SKILL_NAME: &str = "modranth";
const SKILL_URI: &str = "skill://modranth/SKILL.md";
const MARKDOWN: &str = "text/markdown";

struct Server {
    host: Arc<dyn Host>,
}

pub fn serve(host: Arc<dyn Host>) -> Result<(), Box<dyn Error>> {
    tools::CALLER.get_or_init(hook_core::new_secret);
    let runtime = tokio::runtime::Builder::new_current_thread()
        .enable_all()
        .build()?;
    let result = runtime.block_on(async {
        let server = Server { host: host.clone() };
        let service = match server.serve(rmcp::transport::io::stdio()).await {
            Err(ServerInitializeError::ConnectionClosed(_)) => return Ok(()),
            service => service?,
        };
        presence::note_program(service.peer_info().map(|peer| peer.client_info.clone()));
        let staying = tokio::spawn(presence::stay(host.clone()));
        let ended = service.waiting().await;
        staying.abort();
        presence::leave(&*host);
        ended?;
        Ok(())
    });
    runtime.shutdown_background();
    result
}

impl ServerHandler for Server {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(
            ServerCapabilities::builder()
                .enable_tools()
                .enable_resources()
                .enable_skills()
                .build(),
        )
        .with_server_info(
            Implementation::new("modranth", self.host.version()).with_title("Modranth"),
        )
        .with_instructions(INSTRUCTIONS)
    }

    async fn list_tools(
        &self,
        page: Option<PaginatedRequestParams>,
        context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, ErrorData> {
        only_page(page)?;
        presence::note_program(context.client_info());
        Ok(ListToolsResult::with_all_items(
            TOOLS.iter().map(described).collect(),
        ))
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, ErrorData> {
        presence::note_program(context.client_info());
        let tool = tools::find(&request.name).ok_or_else(|| {
            ErrorData::invalid_params(
                format!(
                    "There is no tool \"{}\". There are: {}.",
                    request.name,
                    tools::names()
                ),
                None,
            )
        })?;
        let host = self.host.clone();
        let inputs = request.arguments.unwrap_or_default();
        let result = tokio::task::spawn_blocking(move || work(tool, &*host, inputs, &context))
            .await
            .map_err(|error| ErrorData::internal_error(error.to_string(), None))?;
        Ok(result.into())
    }

    async fn list_resources(
        &self,
        page: Option<PaginatedRequestParams>,
        _: RequestContext<RoleServer>,
    ) -> Result<ListResourcesResult, ErrorData> {
        only_page(page)?;
        let file = Resource::new(SKILL_URI, SKILL_NAME)
            .with_description(description())
            .with_mime_type(MARKDOWN);
        Ok(ListResourcesResult::with_all_items(vec![file]))
    }

    async fn list_resource_templates(
        &self,
        page: Option<PaginatedRequestParams>,
        _: RequestContext<RoleServer>,
    ) -> Result<ListResourceTemplatesResult, ErrorData> {
        only_page(page)?;
        Ok(ListResourceTemplatesResult::with_all_items(Vec::new()))
    }

    async fn read_resource(
        &self,
        request: ReadResourceRequestParams,
        _: RequestContext<RoleServer>,
    ) -> Result<ReadResourceResponse, ErrorData> {
        known(&request.uri)?;
        let file = ResourceContents::text(SKILL, SKILL_URI).with_mime_type(MARKDOWN);
        Ok(ReadResourceResult::new(vec![file]).into())
    }

    async fn list_skills(
        &self,
        page: Option<PaginatedRequestParams>,
        _: RequestContext<RoleServer>,
    ) -> Result<ListSkillsResult, ErrorData> {
        only_page(page)?;
        Ok(ListSkillsResult::with_all_items(vec![skill()]))
    }

    async fn get_skill(
        &self,
        request: GetSkillRequestParams,
        _: RequestContext<RoleServer>,
    ) -> Result<GetSkillResult, ErrorData> {
        known(&request.uri).map_err(|error| ErrorData::invalid_params(error.message, None))?;
        Ok(GetSkillResult::new(skill()))
    }
}

fn described(tool: &Tool) -> rmcp::model::Tool {
    let mut hints = ToolAnnotations::new()
        .read_only(tool.effect == Effect::Reads)
        .open_world(tool.online);
    if tool.effect != Effect::Reads {
        hints = hints.destructive(tool.effect == Effect::Destroys);
    }
    rmcp::model::Tool::new(tool.name, tool.about, tool.schema())
        .with_title(tool.title)
        .with_annotations(hints)
}

fn work(
    tool: &Tool,
    host: &dyn Host,
    inputs: Map<String, Value>,
    context: &RequestContext<RoleServer>,
) -> CallToolResult {
    let begin = Instant::now();
    let token = context.meta.get_progress_token();
    let progress = |said: &str| {
        let Some(token) = token.clone() else {
            return;
        };
        let note =
            ProgressNotificationParam::new(token, begin.elapsed().as_secs_f64()).with_message(said);
        let _ = tokio::runtime::Handle::current().block_on(context.peer.notify_progress(note));
    };
    match tool.run(host, inputs, &progress, &|| context.ct.is_cancelled()) {
        Ok(answer) => CallToolResult::structured(answer.json()),
        Err(trouble) => CallToolResult::structured_error(trouble.json()),
    }
}

fn description() -> &'static str {
    SKILL
        .lines()
        .find_map(|line| line.strip_prefix("description: "))
        .unwrap_or_default()
}

fn skill() -> Skill {
    Skill::new(
        SKILL_URI,
        SkillFrontmatter::new(SKILL_NAME, description()),
        SkillResources::Files(vec![SkillResource::from_bytes(SKILL_URI, SKILL.as_bytes())]),
    )
}

fn only_page(page: Option<PaginatedRequestParams>) -> Result<(), ErrorData> {
    match page.and_then(|page| page.cursor) {
        Some(_) => Err(ErrorData::invalid_params("There is only one page.", None)),
        None => Ok(()),
    }
}

fn known(uri: &str) -> Result<(), ErrorData> {
    if uri == SKILL_URI {
        return Ok(());
    }
    Err(ErrorData::resource_not_found(
        format!("There is no {uri}, only {SKILL_URI}."),
        None,
    ))
}
