/** Small modal dialogs (create a game or an account, edit a field, confirm a deletion). */
import { type FC, type FormEvent, type ReactNode, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Heading } from "react-aria-components";
import { TriangleAlert as AlertTriangle } from "lucide-react";
import { Dialog, Modal, ModalOverlay } from "@/components/application/modals/modal";
import { Button } from "@/components/base/buttons/button";
import { CloseButton } from "@/components/base/buttons/close-button";
import { FeaturedIcon } from "@/components/foundations/featured-icon/featured-icon";
import { errorMessage } from "../i18n/errors";

interface AppModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  icon?: FC<{ className?: string }>;
  tone?: "brand" | "error";
  /** the body: form fields, a message */
  children?: ReactNode;
  /** the primary action; the modal is a form and Enter submits it */
  submitLabel: string;
  onSubmit: () => void | Promise<void>;
  busy?: boolean;
  submitDisabled?: boolean;
  error?: unknown;
  /** the secondary button's text (default: Cancel) */
  cancelLabel?: string;
  /** a wider dialog, for previews */
  wide?: boolean;
  /** only the primary button (when cancelling would do the same) */
  hideCancel?: boolean;
}

export function AppModal({
  isOpen,
  onClose,
  title,
  description,
  icon,
  tone = "brand",
  children,
  submitLabel,
  onSubmit,
  busy,
  submitDisabled,
  error,
  cancelLabel,
  wide,
  hideCancel,
}: AppModalProps) {
  const { t } = useTranslation();
  const submit = (ev: FormEvent) => {
    ev.preventDefault();
    void onSubmit();
  };
  return (
    <ModalOverlay isOpen={isOpen} onOpenChange={(open) => !open && onClose()} isDismissable>
      <Modal className={wide ? "max-w-2xl" : "max-w-md"}>
        <Dialog aria-label={title}>
          <form onSubmit={submit} className="relative w-full">
            <CloseButton
              label={t("common.close")}
              onPress={onClose}
              className="absolute top-3 right-3"
            />
            <div className="flex flex-col gap-4 px-4 pt-5 sm:px-6 sm:pt-6">
              <FeaturedIcon
                icon={icon ?? AlertTriangle}
                color={tone}
                theme="light"
                size="lg"
                className="max-sm:hidden"
              />
              <div className="flex flex-col gap-1 pr-8">
                <Heading slot="title" className="text-md font-semibold text-primary">
                  {title}
                </Heading>
                {description && <div className="text-sm text-tertiary">{description}</div>}
              </div>
            </div>
            {children && <div className="flex flex-col gap-4 px-4 pt-5 sm:px-6">{children}</div>}
            {error ? (
              <p className="px-4 pt-4 text-sm text-error-primary sm:px-6">{errorMessage(error)}</p>
            ) : null}
            <div
              className={
                hideCancel
                  ? "flex flex-col gap-3 p-4 pt-6 sm:px-6 sm:pt-8 sm:pb-6"
                  : "flex flex-col-reverse gap-3 p-4 pt-6 sm:grid sm:grid-cols-2 sm:px-6 sm:pt-8 sm:pb-6"
              }
            >
              {!hideCancel && (
                <Button color="secondary" size="lg" onPress={onClose}>
                  {cancelLabel ?? t("common.cancel")}
                </Button>
              )}
              <Button
                type="submit"
                size="lg"
                color={tone === "error" ? "primary-destructive" : "primary"}
                isLoading={busy}
                isDisabled={submitDisabled}
              >
                {submitLabel}
              </Button>
            </div>
          </form>
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}

/** A yes/no question before something that cannot be undone. */
export function ConfirmDialog({
  question,
  onClose,
  onConfirm,
}: {
  question: {
    title: string;
    message: ReactNode;
    confirm: string;
    icon?: FC<{ className?: string }>;
  } | null;
  onClose: () => void;
  onConfirm: () => Promise<void> | void;
}) {
  // keep the text on screen while the dialog fades out
  const last = useRef(question);
  if (question) last.current = question;
  const shown = question ?? last.current;
  return (
    <AppModal
      isOpen={question !== null}
      onClose={onClose}
      title={shown?.title ?? ""}
      description={shown?.message}
      icon={shown?.icon}
      tone="error"
      submitLabel={shown?.confirm ?? ""}
      onSubmit={async () => {
        await onConfirm();
        onClose();
      }}
    />
  );
}
