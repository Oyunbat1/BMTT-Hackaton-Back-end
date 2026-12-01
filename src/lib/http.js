import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Wraps a route handler so thrown HttpError / ZodError become JSON responses. */
export function route(fn) {
  return async (...args) => {
    try {
      return await fn(...args);
    } catch (err) {
      if (err instanceof HttpError) {
        return Response.json({ error: err.message }, { status: err.status });
      }
      if (err instanceof ZodError) {
        return Response.json({ error: "Мэдээлэл буруу байна", issues: err.issues }, { status: 400 });
      }
      console.error(err);
      return Response.json({ error: "Системд алдаа гарлаа. Дахин оролдоно уу." }, { status: 500 });
    }
  };
}

/** Parses a JSON body; an empty body becomes {} so zod reports missing fields. */
export async function readJson(req) {
  const text = await req.text();
  if (!text.trim()) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Мэдээлэл буруу байна");
  }
}
