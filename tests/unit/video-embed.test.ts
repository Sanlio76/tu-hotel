import { describe, expect, it } from "vitest";

import {
  parseVideoUrl,
  videoCanonicalUrl,
  videoEmbedUrl,
  videoRefOf,
  videoThumbnailUrl,
} from "@/lib/video-embed";

describe("parseVideoUrl (YouTube)", () => {
  it("acepta watch, youtu.be, shorts, embed y live, con parámetros extra", () => {
    const id = "dQw4w9WgXcQ";
    for (const url of [
      `https://www.youtube.com/watch?v=${id}`,
      `https://www.youtube.com/watch?v=${id}&t=42s&list=PL123`,
      `https://youtube.com/watch?v=${id}&feature=share`,
      `https://m.youtube.com/watch?v=${id}`,
      `https://music.youtube.com/watch?v=${id}`,
      `https://youtu.be/${id}`,
      `https://youtu.be/${id}?si=abc123`,
      `https://www.youtube.com/shorts/${id}`,
      `https://www.youtube.com/embed/${id}`,
      `https://www.youtube.com/live/${id}?si=x`,
    ]) {
      expect(parseVideoUrl(url), url).toEqual({ provider: "youtube", id });
    }
  });

  it("rechaza hosts parecidos, ids inválidos y credenciales embebidas", () => {
    for (const url of [
      "https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ",
      "https://www-youtube.com/watch?v=dQw4w9WgXcQ",
      "https://www.youtube.com/watch?v=corto",
      "https://www.youtube.com/watch?v=dQw4w9WgXcQextra",
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ" onclick="alert(1)',
      "https://www.youtube.com/watch",
      "https://www.youtube.com/feed/subscriptions",
      "https://youtu.be/",
      "https://user:pass@www.youtube.com/watch?v=dQw4w9WgXcQ",
      "javascript:alert(1)",
      "no es una url",
      "",
    ]) {
      expect(parseVideoUrl(url), url).toBeNull();
    }
  });
});

describe("parseVideoUrl (Vimeo)", () => {
  it("acepta vimeo.com/{id} y player.vimeo.com/video/{id}", () => {
    expect(parseVideoUrl("https://vimeo.com/123456789")).toEqual({ provider: "vimeo", id: "123456789" });
    expect(parseVideoUrl("https://player.vimeo.com/video/123456789?h=abc")).toEqual({
      provider: "vimeo",
      id: "123456789",
    });
  });

  it("rechaza ids no numéricos, hosts parecidos y rutas de más", () => {
    for (const url of [
      "https://vimeo.com/abc123",
      "https://vimeo.com/123456789/extra",
      "https://vimeo.evil.com/123456789",
      "https://player.vimeo.com/123456789",
    ]) {
      expect(parseVideoUrl(url), url).toBeNull();
    }
  });
});

describe("videoEmbedUrl / videoThumbnailUrl / videoCanonicalUrl", () => {
  it("arma siempre los dominios del reproductor permitidos por la CSP", () => {
    expect(videoEmbedUrl({ provider: "youtube", id: "dQw4w9WgXcQ" })).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ",
    );
    expect(videoEmbedUrl({ provider: "vimeo", id: "123456789" })).toBe(
      "https://player.vimeo.com/video/123456789",
    );
    expect(videoThumbnailUrl({ provider: "youtube", id: "dQw4w9WgXcQ" })).toBe(
      "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg",
    );
    expect(videoThumbnailUrl({ provider: "vimeo", id: "123456789" })).toBeNull();
    expect(videoCanonicalUrl({ provider: "youtube", id: "dQw4w9WgXcQ" })).toBe(
      "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    );
    expect(videoCanonicalUrl({ provider: "vimeo", id: "123456789" })).toBe("https://vimeo.com/123456789");
  });
});

describe("videoRefOf", () => {
  it("solo acepta ids que matchean el formato de su proveedor", () => {
    expect(videoRefOf({ videoProvider: "youtube", videoId: "dQw4w9WgXcQ" })).toEqual({
      provider: "youtube",
      id: "dQw4w9WgXcQ",
    });
    expect(videoRefOf({ videoProvider: "youtube", videoId: "123456789" })).toBeNull();
    expect(videoRefOf({ videoProvider: "vimeo", videoId: "abc" })).toBeNull();
    expect(videoRefOf({})).toBeNull();
  });
});
