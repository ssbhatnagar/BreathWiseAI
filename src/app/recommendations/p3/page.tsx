import { redirect } from "next/navigation";
import { ROUTES } from "@/shared/constants/app";

export default function P3RedirectPage() {
  redirect(ROUTES.RECOMMENDATIONS);
  return null;
}
