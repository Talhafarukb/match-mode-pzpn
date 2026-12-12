import { Suspense } from "react";
import { Loading } from "@/components/Shell";
import TvScreen from "@/components/TvScreen";

export default function Page({ params }: PageProps<"/tv/[id]">) {
  return (
    <Suspense fallback={<Loading label="Warming up" />}>
      <TvScreen params={params} />
    </Suspense>
  );
}
