/** @jsxImportSource react */
import { useState } from "react";
import { Loader2 } from "@/brand/icons";

import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { t } from "../../../../i18n";
import { TextInput } from "../../../design-system/text-input";
import type { CreateLibraryItemInput } from "../library";
import { LibraryPage } from "./library-page";

export const libraryFieldClass = [
  "rounded-xl border-transparent bg-dls-hover shadow-none ring-0",
  "before:hidden before:shadow-none",
  "focus:border-transparent focus:ring-0",
  "focus-visible:border-transparent focus-visible:ring-0",
].join(" ");

export type AddLibraryItemPageProps = {
  busy?: boolean;
  onClose: () => void;
  onCreate: (input: CreateLibraryItemInput) => Promise<unknown>;
};

export function AddLibraryItemPage(props: AddLibraryItemPageProps) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [instructions, setInstructions] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleClose = () => {
    if (submitting) return;
    props.onClose();
  };

  const handleSubmit = async () => {
    if (submitting) return;
    if (!name.trim()) {
      setError(t("extensions.add_name_required"));
      return;
    }
    if (!description.trim()) {
      setError(t("extensions.add_skill_when_required"));
      return;
    }
    if (!instructions.trim()) {
      setError(t("extensions.add_skill_what_required"));
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      await props.onCreate({ name: name.trim(), description: description.trim(), instructions: instructions.trim() });
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : t("common.something_went_wrong"));
      setSubmitting(false);
    }
  };

  const busy = submitting || props.busy === true;

  return (
    <LibraryPage
      title={t("extensions.create_skill_title")}
      crumbs={[{ label: t("extensions.create_skill_title") }]}
      testId="library-create-page"
      backDisabled={busy}
      onBack={handleClose}
      footerNote={t("extensions.add_page_local_note")}
      actions={(
        <>
          <Button variant="outline" disabled={busy} onClick={handleClose}>
            {t("common.cancel")}
          </Button>
          <Button disabled={busy} onClick={() => void handleSubmit()}>
            {busy ? <Loader2 size={14} className="animate-spin" /> : null}
            {t("extensions.create_skill_submit")}
          </Button>
        </>
      )}
    >
      <div className="flex flex-col gap-5">
        <TextInput
          label={t("extensions.add_name_label")}
          value={name}
          autoFocus
          disabled={busy}
          maxLength={64}
          placeholder={t("extensions.add_skill_name_placeholder")}
          className={libraryFieldClass}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <TextInput
          label={t("extensions.add_skill_when_label")}
          value={description}
          disabled={busy}
          maxLength={1024}
          placeholder={t("extensions.add_skill_description_placeholder")}
          className={libraryFieldClass}
          onChange={(event) => setDescription(event.currentTarget.value)}
        />
        <label className="block">
          <div className="mb-1 text-sm font-medium text-dls-text">{t("extensions.add_skill_what_label")}</div>
          <Textarea
            value={instructions}
            disabled={busy}
            rows={6}
            className={`min-h-32 leading-6 ${libraryFieldClass}`}
            placeholder={t("extensions.add_skill_body_placeholder")}
            onChange={(event) => setInstructions(event.currentTarget.value)}
          />
        </label>
      </div>

      {error ? (
        <div role="alert" className="rounded-2xl border border-red-6 bg-red-2 px-4 py-3 text-sm text-red-11">
          {error}
        </div>
      ) : null}
    </LibraryPage>
  );
}
