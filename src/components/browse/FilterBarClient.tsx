"use client";

import { Suspense } from "react";
import { FilterBar } from "@/components/browse/FilterBar";

export function FilterBarClient() {
  return (
    <Suspense
      fallback={
        <div
          className="h-10 bg-zinc-900/50 rounded-xl max-w-md"
          aria-hidden="true"
        />
      }
    >
      <FilterBar />
    </Suspense>
  );
}
