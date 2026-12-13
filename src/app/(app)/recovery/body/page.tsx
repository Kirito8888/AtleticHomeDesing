import { redirect } from "next/navigation";

/** v3.8 AT7a · La antropometría vive ahora en la vista del domingo (cifrada, con fotos y tendencia). */
export default function BodyPage() {
  redirect("/recovery/domingo");
}
