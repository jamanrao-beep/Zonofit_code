import { resolveGoogleSystemPath } from "@/lib/googleReturn";

export function redirectSystemPath({
  path,
  initial,
}: {
  path: string;
  initial: boolean;
}): string | null {
  try {
    return resolveGoogleSystemPath(path, initial);
  } catch {
    return "/";
  }
}
