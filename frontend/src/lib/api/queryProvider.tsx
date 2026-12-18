"use client";

import {
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { ZodError } from "zod";
import { ApiError } from "@/lib/api/client";

function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) {
    return false;
  }
  if (error instanceof ZodError) {
    return false;
  }
  if (error instanceof ApiError) {
    if (error.code === "ABORTED") {
      return false;
    }
    if (error.status !== null && error.status >= 400 && error.status < 500) {
      return false;
    }
    return error.retryable;
  }
  return true;
}

export function createScientificQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        gcTime: 5 * 60_000,
        refetchOnWindowFocus: false,
        refetchOnReconnect: true,
        retry: shouldRetryQuery,
      },
      mutations: {
        retry: false,
      },
    },
  });
}

export interface BtwinQueryProviderProps {
  children: ReactNode;
}

export function BtwinQueryProvider({ children }: BtwinQueryProviderProps) {
  const [queryClient] = useState<QueryClient>(() =>
    createScientificQueryClient(),
  );

  return (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
}
