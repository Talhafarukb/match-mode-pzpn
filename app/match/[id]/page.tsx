import { Suspense } from "react";
import MatchScreen from "@/components/MatchScreen";
import { Loading } from "@/components/Shell";

export default function Page({ params }: PageProps<"/match/[id]">) {
  return (
    <Suspense fallback={<Loading label="Warming up" />}>
      <MatchScreen params={params} />
    </Suspense>
  );
}
