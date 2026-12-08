import { changePost, EditorialError, listPosts, parseCommand } from "../../../../lib/editorial";

type Context = { params: Promise<{ workspaceId: string }> };
const headers = { "Cache-Control": "private, no-store" };

function handleError(error: unknown) {
  if (!(error instanceof EditorialError)) throw error;
  return Response.json({ error: error.message }, { status: error.status, headers });
}

export async function GET(request: Request, context: Context) {
  const { workspaceId } = await context.params;
  try {
    return Response.json({ posts: await listPosts(request.headers, workspaceId) }, { headers });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request, context: Context) {
  const origin = new URL(process.env.BETTER_AUTH_URL!).origin;
  if (request.headers.get("origin") !== origin) {
    return Response.json({ error: "Запрос отклонён." }, { status: 403, headers });
  }
  const { workspaceId } = await context.params;
  try {
    const body: unknown = await request.json().catch(() => null);
    const result = await changePost(request.headers, workspaceId, parseCommand(body));
    return Response.json(result.body, { status: result.status, headers });
  } catch (error) {
    return handleError(error);
  }
}
