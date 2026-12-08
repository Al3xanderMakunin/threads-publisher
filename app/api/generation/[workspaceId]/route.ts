import { EditorialError } from "../../../../lib/editorial";
import { changeGeneration, listGeneration } from "../../../../lib/generation";

type Context = { params: Promise<{ workspaceId: string }> };
const headers = { "Cache-Control": "private, no-store" };

function handleError(error: unknown) {
  if (!(error instanceof EditorialError)) throw error;
  return Response.json({ error: error.message }, { status: error.status, headers });
}

export async function GET(request: Request, { params }: Context) {
  try {
    return Response.json(await listGeneration(request.headers, (await params).workspaceId), { headers });
  } catch (error) {
    return handleError(error);
  }
}

export async function POST(request: Request, { params }: Context) {
  if (request.headers.get("origin") !== new URL(process.env.BETTER_AUTH_URL!).origin) {
    return Response.json({ error: "Запрос отклонён." }, { status: 403, headers });
  }
  try {
    const body: unknown = await request.json().catch(() => null);
    const result = await changeGeneration(request.headers, (await params).workspaceId, body);
    return Response.json(result, { status: 200, headers });
  } catch (error) {
    return handleError(error);
  }
}
