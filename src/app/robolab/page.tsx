"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Box,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

export default function RoboLabPage() {
  const [showHeader, setShowHeader] = useState(false);

  return (
    <section
      className="relative flex h-dvh min-h-0 w-full flex-col overflow-hidden"
    >
      {/* Auto-hide navigation */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-50"
        onMouseEnter={() => setShowHeader(true)}
        onMouseLeave={() => setShowHeader(false)}
        onFocusCapture={() => setShowHeader(true)}
        onBlurCapture={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) {
            setShowHeader(false);
          }
        }}
      >
        <div
          className={`absolute inset-x-0 top-0 transition-transform duration-300 ease-in-out motion-reduce:transition-none ${
            showHeader
              ? "translate-y-0"
              : "-translate-y-full"
          }`}
        >
          {/* Navigation header */}
          <header
            className="pointer-events-auto flex h-14 items-center gap-4 border-b bg-card px-4 shadow-md"
          >
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-accent"
            >
              <ArrowLeft className="size-4" />
              Trang chủ
            </Link>

            <div className="flex items-center gap-2">
              <Box className="size-5" />
              <h1 className="text-base font-bold sm:text-lg">
                Phòng RoboLab 3D
              </h1>
            </div>
          </header>

          {/* Reveal handle */}
          <div className="absolute inset-x-0 top-full flex justify-center">
            <button
              type="button"
              aria-label={
                showHeader
                  ? "Ẩn thanh điều hướng"
                  : "Hiện thanh điều hướng"
              }
              aria-expanded={showHeader}
              onClick={() => setShowHeader((value) => !value)}
              className="pointer-events-auto flex h-5 w-16 items-center justify-center rounded-b-lg bg-[#c5ed88] text-[#192a21] shadow-md hover:bg-[#d6f5a5]"
            >
              {showHeader ? (
                <ChevronUp className="size-4" />
              ) : (
                <ChevronDown className="size-4" />
              )}
            </button>
          </div>
        </div>

        {/* Hover trigger at the top edge */}
        {!showHeader && (
          <div
            aria-hidden="true"
            className="pointer-events-auto absolute inset-x-0 top-0 h-1"
          />
        )}
      </div>

      {/* Full-screen RoboLab */}
      <iframe
        src="/robolab/index.html"
        title="RoboLab Studio"
        className="block min-h-0 w-full flex-1 border-0"
        allowFullScreen
      />
    </section>
  );
}
