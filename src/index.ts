import * as Sentry from "@sentry/cloudflare";

export default Sentry.withSentry<Env>(env => ({
    dsn: "https://0299849066e3bcf4626b214897b6c17f@o447951.ingest.us.sentry.io/4510555608449024",
    tracesSampleRate: 1,
    enableLogs: true
}), {
	async fetch(request): Promise<Response> {
		const url = new URL(request.url);
		switch (url.pathname) {
			case '/message':
				return new Response('Hello, World!');
			default:
				return new Response('Not Found', { status: 404 });
		}
	},
} satisfies ExportedHandler<Env>);