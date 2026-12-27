import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import type { AiSettingsViewProps, ConnectedProvider } from "./ai-view";
import { accountMethod, ProviderAccessError } from "@/react-app/infra/provider-accounts";

export function DisconnectProviderDialog({ settings, removing, onClose }: {
  settings: Pick<AiSettingsViewProps, "localProviderStates" | "onDisconnectProvider" | "busy" | "providerAuthBusy">;
  removing: ConnectedProvider;
  onClose: () => void;
}) {
  const accounts = removing.accounts ?? [];
  const [selected, setSelected] = useState(accounts.length === 1 ? accounts[0] : undefined);
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  const unavailable = settings.localProviderStates?.get(removing.id) === "not_on_engine";
  const disconnect = async () => {
    setPending(true);
    try {
      await settings.onDisconnectProvider(removing.id, selected?.id);
      onClose();
    } catch (error) {
      setFailure(error instanceof ProviderAccessError ? error.message : "Couldn’t confirm removal. Refresh the provider list and try again.");
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog open onOpenChange={open => { if (!open && !pending) onClose(); }}>
      <DialogContent showCloseButton={!pending}>
        <DialogTitle>Disconnect {removing.name}?</DialogTitle>
        <DialogDescription className="break-words">
          {selected ? `Remove ${accountMethod(removing.id, selected)} · ${selected.label} from this device? Other saved accounts will stay on this device.`
            : accounts.length ? "Choose one account to disconnect from this device."
            : unavailable ? "This provider is unavailable. Remove its saved connection from this device?"
            : "This removes your personal connection from this device. Team connections won’t change."}
        </DialogDescription>
        {accounts.length > 1 && <div className="grid max-h-[45vh] gap-1 overflow-y-auto">
          {accounts.map((account, index) => (
            <Button key={account.id} variant={selected === account ? "secondary" : "ghost"} disabled={pending}
              className="justify-start" aria-pressed={selected === account}
              onClick={() => { setSelected(account); setFailure(""); }}>
              <span className="truncate">{index + 1}. {accountMethod(removing.id, account)} · {account.label}</span>
              {index === 0 && <span className="text-muted-foreground">Active</span>}
            </Button>
          ))}
        </div>}
        {failure && <p role="alert">{failure}</p>}
        <DialogFooter>
          <Button variant="ghost" disabled={pending} onClick={onClose}>Cancel</Button>
          <Button variant="destructive" disabled={pending || settings.busy || settings.providerAuthBusy || (!!accounts.length && !selected)}
            onClick={() => void disconnect()}>Disconnect</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
