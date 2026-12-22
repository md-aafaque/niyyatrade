"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import { unstable_catchError, type ErrorInfo } from "next/error";
import { ErrorState } from "@/components/ui/error-state";

/**
 * Keeps a crash inside one section of a page: the rest of the page keeps
 * working, and the section offers a retry. Built on Next's
 * unstable_catchError (16.2), which lets redirect() and notFound() through
 * and clears itself on navigation. Each route's error.tsx still catches
 * anything outside a section.
 */
function SectionFallback(
  { title }: { title: string },
  { error, unstable_retry }: ErrorInfo,
) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <ErrorState
      title={`${title} couldn't load`}
      message="This part of the page hit an error. The rest of the page still works."
      onRetry={() => unstable_retry()}
    />
  );
}

export const SectionBoundary = unstable_catchError(SectionFallback);
