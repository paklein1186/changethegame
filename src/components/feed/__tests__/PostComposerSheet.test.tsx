import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PostDraftState } from "../PostComposer";

let composer: { onPosted?: () => void; onDraftChange?: (s: PostDraftState) => void } = {};
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
vi.mock("@/components/feed/DestinationPostComposer", () => ({
  DestinationPostComposer: (props: typeof composer) => {
    composer = props;
    return <textarea aria-label="champ" />;
  },
}));

import { PostComposerSheet } from "../PostComposerSheet";

const field = () => screen.queryByLabelText("champ");
const pressClose = () => fireEvent.click(screen.getByText("uiSheet.close"));

describe("PostComposerSheet", () => {
  beforeEach(() => {
    render(<PostComposerSheet />);
    expect(field()).toBeNull();
    fireEvent.click(screen.getByText("fil.post.open"));
    expect(field()).not.toBeNull();
  });

  it("closes at once when nothing is written", async () => {
    pressClose();
    await waitFor(() => expect(field()).toBeNull());
  });

  it("asks before throwing a draft away, and keeps it if the person goes on", async () => {
    act(() => composer.onDraftChange?.("draft"));
    pressClose();
    fireEvent.click(await screen.findByText("fil.post.keepWriting"));
    expect(field()).not.toBeNull();
    pressClose();
    fireEvent.click(await screen.findByText("fil.post.discard"));
    await waitFor(() => expect(field()).toBeNull());
  });

  it("stays open while sending, then closes once posted", async () => {
    act(() => composer.onDraftChange?.("sending"));
    pressClose();
    expect(field()).not.toBeNull();
    expect(screen.queryByText("fil.post.discardTitle")).toBeNull();
    act(() => composer.onPosted?.());
    await waitFor(() => expect(field()).toBeNull());
  });
});
