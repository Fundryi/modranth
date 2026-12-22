#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <webkit2/webkit2.h>

__attribute__((used)) static const char VERSION_RECORD[] = "Environment\nApp version: 9.8.7\nEnd";
static const char INIT_SCRIPT[] =
    "Object.defineProperty(window,'__TAURI_INTERNALS__',{value:{metadata:{}}});";
static const char FIRST_SCRIPT[] =
    "<script>window.webkit.messageHandlers.ipc.postMessage(JSON.stringify("
    "{page:location.href,top:window===top,probe:window.__probe||null}))</script>";

static WebKitWebView *main_view;
static WebKitWebContext *context;
static gboolean use_request;
static int stage;

static void on_scheme(WebKitURISchemeRequest *request, gpointer data)
{
    const char *path = webkit_uri_scheme_request_get_path(request);
    gboolean frame = path && strcmp(path, "/frame") == 0;
    char *html = g_strdup_printf("<!doctype html>%s%s", FIRST_SCRIPT,
        frame ? "" : "<iframe src='/frame'></iframe>");
    gsize length = strlen(html);
    GInputStream *stream = g_memory_input_stream_new_from_data(html, length, g_free);
    webkit_uri_scheme_request_finish(request, stream, length, "text/html");
    g_object_unref(stream);
}

static void on_message(WebKitUserContentManager *manager, WebKitJavascriptResult *result, gpointer label)
{
    char *text = jsc_value_to_string(webkit_javascript_result_get_js_value(result));
    printf("message window=%s %s\n", (const char *)label, text);
    fflush(stdout);
    g_free(text);
}

static WebKitWebView *open_window(const char *label, const char *uri)
{
    WebKitUserContentManager *manager = webkit_user_content_manager_new();
    WebKitWebView *view = WEBKIT_WEB_VIEW(g_object_new(WEBKIT_TYPE_WEB_VIEW,
        "user-content-manager", manager, "web-context", context, NULL));
    g_signal_connect(manager, "script-message-received::ipc", G_CALLBACK(on_message), (gpointer)label);
    webkit_user_content_manager_register_script_message_handler(manager, "ipc");

    GtkWidget *window = gtk_window_new(GTK_WINDOW_TOPLEVEL);
    gtk_container_add(GTK_CONTAINER(window), GTK_WIDGET(view));

    WebKitUserScript *script = webkit_user_script_new(INIT_SCRIPT, WEBKIT_USER_CONTENT_INJECT_TOP_FRAME,
        WEBKIT_USER_SCRIPT_INJECT_AT_DOCUMENT_START, NULL, NULL);
    webkit_user_content_manager_add_script(manager, script);
    webkit_user_script_unref(script);

    if (use_request) {
        WebKitURIRequest *request = webkit_uri_request_new(uri);
        webkit_web_view_load_request(view, request);
        g_object_unref(request);
    } else {
        webkit_web_view_load_uri(view, uri);
    }
    gtk_widget_show_all(window);
    return view;
}

static void report_processes(void)
{
    printf("env LD_PRELOAD=%s\n", getenv("LD_PRELOAD") ? "set" : "unset");
    fflush(stdout);
    int status = system("for p in $(pgrep -P $PPID); do printf 'child %s maps=' \"$(cat /proc/$p/comm)\";"
                        " grep -c libmodranth /proc/$p/maps; done");
    printf("children listed status=%d\n", status);
}

static gboolean on_step(gpointer data)
{
    switch (stage++) {
    case 0:
        open_window("signin", "other://login/");
        return TRUE;
    case 1:
        webkit_web_view_reload(main_view);
        return TRUE;
    case 2:
        webkit_web_view_load_uri(main_view, "tauri://localhost/");
        return TRUE;
    case 3:
        report_processes();
        return TRUE;
    default:
        gtk_main_quit();
        return FALSE;
    }
}

int main(int argc, char **argv)
{
    use_request = argc > 1 && strcmp(argv[1], "request") == 0;
    gtk_init(&argc, &argv);
    context = webkit_web_context_new_ephemeral();
    webkit_web_context_register_uri_scheme(context, "tauri", on_scheme, NULL, NULL);
    webkit_web_context_register_uri_scheme(context, "other", on_scheme, NULL, NULL);
    main_view = open_window("main", "tauri://localhost");
    g_timeout_add(3000, on_step, NULL);
    gtk_main();
    return 0;
}
