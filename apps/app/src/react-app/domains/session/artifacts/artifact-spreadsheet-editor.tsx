/** @jsxImportSource react */
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader2, Plus } from "@/brand/icons";

import { Button } from "@/components/ui/button";
import { parseSpreadsheet, serializeSpreadsheet, type SpreadsheetRows } from "./artifact-spreadsheet-model";
import { cn } from "@/lib/utils";
import type { Data } from "./open-target";

type ArtifactSpreadsheetEditorProps = {
  className?: string;
  name: string;
  content: Data;
  saving?: boolean;
  onSave?: (payload: Data) => void | Promise<void>;
};

function cloneRows(rows: SpreadsheetRows): SpreadsheetRows {
  return rows.map((row) => [...row]);
}

function normalizeShape(rows: SpreadsheetRows): SpreadsheetRows {
  const width = Math.max(1, ...rows.map((row) => row.length));

  return rows.map((row) => Array.from({ length: width }, (_, index) => row[index] ?? ""));
}

const workbookKeys = new WeakMap<ArrayBuffer, number>();
let nextWorkbookKey = 0;

function workbookKey(bytes: ArrayBuffer) {
  let key = workbookKeys.get(bytes);
  if (key === undefined) {
    key = nextWorkbookKey++;
    workbookKeys.set(bytes, key);
  }
  return key;
}

function sameRows(left: SpreadsheetRows, right: SpreadsheetRows) {
  return left === right || JSON.stringify(left) === JSON.stringify(right);
}

function useSpreadsheet({ name, content, onSave }: ArtifactSpreadsheetEditorProps) {
  const { data, error, isLoading } = useQuery({
    queryKey: ["artifact-spreadsheet", name, content.kind, content.kind === "binary" ? workbookKey(content.data) : content.data] as const,
    queryFn: async () => normalizeShape(await parseSpreadsheet({ name, content })),
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
  });

  const [rows, setRows] = useState<SpreadsheetRows>([[""]]);
  const [baseRows, setBaseRows] = useState<SpreadsheetRows>([[""]]);
  const isDirty = useMemo(() => !sameRows(rows, baseRows), [baseRows, rows]);
  const rowsRef = useRef(rows);
  const baseRowsRef = useRef(baseRows);
  const savingRef = useRef(false);
  useEffect(() => {
    if (!data) {
      return;
    }

    if (!savingRef.current && sameRows(rowsRef.current, baseRowsRef.current)) {
      rowsRef.current = data;
      setRows(data);
    }
    baseRowsRef.current = data;
    setBaseRows(data);
  }, [data]);

  const { mutate, error: saveError, isPending: isSaving } = useMutation({
    mutationFn: async (submittedRows: SpreadsheetRows) => {
      if (!onSave) throw new Error("This sheet can only be viewed here.");
      const serialized = await serializeSpreadsheet(name, submittedRows);

      await onSave(serialized);
    },
    onSuccess: (_result, submittedRows) => {
      savingRef.current = false;
      baseRowsRef.current = submittedRows;
      setBaseRows(submittedRows);
    },
    onError: () => {
      savingRef.current = false;
    },
  });

  const changeRows = (update: (current: SpreadsheetRows) => SpreadsheetRows) => {
    const next = update(rowsRef.current);
    rowsRef.current = next;
    setRows(next);
  };

  const updateCell = (rowIndex: number, columnIndex: number, value: string) => {
    changeRows((current) => {
      const next = cloneRows(current);

      next[rowIndex] = [...(next[rowIndex] ?? [])];
      next[rowIndex][columnIndex] = value;

      return normalizeShape(next);
    });
  };

  const save = () => {
    savingRef.current = true;
    mutate(rowsRef.current);
  };
  const addRow = () => changeRows((current) => [...current, Array.from({ length: Math.max(1, current[0]?.length ?? 1) }, () => "")]);
  const addColumn = () => changeRows((current) => current.map((row) => [...row, ""]));
  const discard = () => {
    changeRows(() => baseRowsRef.current);
  };

  return { rows, error, saveError, isLoading, updateCell, addRow, addColumn, discard, isDirty, save, isSaving };
}

export function ArtifactSpreadsheetEditor(props: ArtifactSpreadsheetEditorProps) {
  const sheet = useSpreadsheet(props);
  return (
    <div className="h-full min-h-0">
      <SpreadsheetGrid {...props} sheet={sheet} />
    </div>
  );
}

function SpreadsheetGrid(props: ArtifactSpreadsheetEditorProps & { sheet: ReturnType<typeof useSpreadsheet> }) {
  const { rows, error, isLoading, updateCell, addRow, addColumn, discard, isDirty, save, isSaving } = props.sheet;
  const saving = props.saving || isSaving;

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-4 text-sm text-muted-foreground">
        {error instanceof Error ? error.message : "Failed to parse spreadsheet"}
      </div>
    );
  }

  return (
    <div className={cn("flex h-full min-h-0 flex-col", props.className)}>
      {props.onSave ? (
        <div className="flex shrink-0 items-center gap-2 px-3 py-2 border-b border-border">
          <Button variant="ghost" size="xs" onClick={addRow}><Plus className="size-3" /> Row</Button>
          <Button variant="ghost" size="xs" onClick={addColumn}><Plus className="size-3" /> Column</Button>
          <div className="min-w-0 flex-1" />
          <Button variant="ghost" size="xs" onClick={discard} disabled={!isDirty || saving}>Discard</Button>
          <Button variant="default" size="xs" onClick={save} disabled={!isDirty || saving}>{saving ? "Saving" : "Save"}</Button>
        </div>
      ) : null}
      <div className="min-h-0 flex-1 overflow-auto">
        <table className="w-full border-collapse text-xs">
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.map((cell, columnIndex) => (
                  <td key={columnIndex} className="border-b not-first:border-l border-border p-0 align-top">
                    <input
                      className="h-8 w-full min-w-[120px] bg-transparent px-2 text-foreground outline-none focus:bg-muted/50"
                      value={cell}
                      readOnly={!props.onSave}
                      onChange={(event) => updateCell(rowIndex, columnIndex, event.target.value)}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
