"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { EmptyState } from "@/components/ui/Layout";
import { recipeById } from "@/domain/recipes/library";
import { deleteRecipe, saveRecipe, useData } from "@/state/store";
import { accountsOn } from "@/lib/supabase";
import { unshareRecipe } from "@/state/share";
import { RecipeForm } from "@/components/add/RecipeForm";
import { RecipeView } from "./RecipeView";
import { ShareRecipe } from "./ShareRecipe";
import styles from "./SavedRecipe.module.css";

export function SavedRecipe() {
  const data = useData();
  const id = useSearchParams().get("id") ?? "";
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const confirmRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (confirming) confirmRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [confirming]);
  if (!data) return <div style={{ minHeight: "60vh" }} aria-busy="true" />;

  const r = recipeById(id);
  if (!r)
    return (
      <EmptyState
        title="Recipe not found"
        body="It may have been deleted, or it was saved on another device."
        action={
          <ButtonLink href="/library" variant="secondary">
            Back to library
          </ButtonLink>
        }
      />
    );

  if (editing && r.origin === "you")
    return (
      <div className={styles.edit}>
        <h1 className="t-h1">Edit recipe</h1>
        {accountsOn && !r.copiedFrom && <p className="t-small t-muted">If you’ve shared it, other cooks keep seeing the old version until you turn sharing off and on again.</p>}
        <RecipeForm
          initial={r}
          submitLabel="Save changes"
          onSubmit={(next) => {
            saveRecipe(next);
            setEditing(false);
            window.scrollTo(0, 0);
          }}
          onCancel={() => setEditing(false)}
        />
      </div>
    );

  return (
    <RecipeView
      recipe={r}
      never={data.prefs.never}
      footer={
        r.origin === "you" && (
          <>
          {r.copiedFrom && (
            <p className="t-small t-muted">
              Saved from another cook{r.sharedBy ? `, ${r.sharedBy}` : ""}. It’s your copy: it stays even if they stop sharing it.
            </p>
          )}
          <Button
            variant="secondary"
            block
            onClick={() => {
              setEditing(true);
              window.scrollTo(0, 0);
            }}
          >
            <Icon name="edit" size={20} />
            Edit recipe
          </Button>
          <ShareRecipe recipe={r} />
          <div className={styles.delete}>
            {confirming ? (
              <div ref={confirmRef} className={styles.confirm}>
                <p className="t-small">
                  Delete this recipe? It also comes out of any cook it’s planned in{accountsOn && !r.copiedFrom ? ", and out of other cooks’ library if you shared it" : ""}. This can’t be undone.
                </p>
                <div className={styles.row}>
                  <Button variant="secondary" onClick={() => setConfirming(false)}>
                    Keep it
                  </Button>
                  <Button
                    variant="danger"
                    onClick={() => {
                      // Deleting a shared recipe also takes it out of the library.
                      unshareRecipe(r.id).catch(() => {});
                      deleteRecipe(r.id);
                      router.replace("/library");
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </div>
            ) : (
              <Button variant="text" className={styles.textButton} onClick={() => setConfirming(true)}>
                Delete recipe
              </Button>
            )}
          </div>
          </>
        )
      }
    />
  );
}
