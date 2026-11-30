// The settings for fetching recipes (websites, processor, tokens, jobs, sync), part of src/settingsTab.ts.
import type { Setting } from "obsidian";
import { linesRow, secretRow, type Group, type Row, type RowContext } from "./settingsRows";
import { readExtraProperties } from "./extraProperties";
import { ownFieldNames } from "./noteFormat";
import {
  CLAUDE_TOKEN_ID,
  GITHUB_TOKEN_ID,
  DEFAULT_REPO,
  DEFAULT_ROUTINE,
  routineValid,
  type Processor,
  processorName,
} from "./processor";
import { tr } from "./i18n";

/** Which processor imports go to; the description names the one in use. */
/** Which processor imports go to; the description names the one in use. */
export function processorRow(ctx: RowContext): Row {
  const p = ctx.plugin;
  const text = () => {
    const active = p.processor();
    return tr("setProcessorDesc", {
      active: active
        ? processorName(active)
        : p.settings.processor === "none"
          ? tr("setProcessorNoAi")
          : tr("setProcessorNone"),
    });
  };
  const describe = (s: Setting) => s.setDesc(text());
  return {
    name: tr("setProcessor"),
    desc: text(),
    aliases: ["Claude", "GitHub"],
    render: (s) => {
      describe(s);
      ctx.onRefresh(() => {
        describe(s);
      });
      s.addDropdown((d) =>
        d
          .addOptions({
            auto: tr("modeAuto"),
            none: tr("setNone"),
            claude: "Claude",
            github: tr("setGithubAction"),
            ai: tr("setOwnAi"),
          })
          .setValue(p.settings.processor)
          .onChange(async (v) => {
            await p.save({ processor: v as Processor });
            ctx.refresh();
          }),
      );
    },
  };
}

/** Sync while an import waits (issue #82): only with Claude or GitHub, which deliver through Git. */
export function syncRow(ctx: RowContext): Row {
  const p = ctx.plugin;
  return {
    name: tr("setSync"),
    desc: tr("setSyncDesc"),
    visible: () => {
      const r = p.processorInfo().ready;
      return r.claude || r.github || p.settings.jobs.length > 0;
    },
    render: (s) =>
      s.addToggle((t) =>
        t.setValue(p.settings.syncWhileImporting).onChange((v) => void p.save({ syncWhileImporting: v })),
      ),
  };
}

export function fetchGroup(ctx: RowContext): Group {
  const p = ctx.plugin;
  return {
    heading: tr("setFetchHeading"),
    intro: tr("setFetchIntro"),
    rows: [
      {
        name: tr("setReadLocally"),
        desc: tr("setReadLocallyDesc"),
        render: (s) =>
          s.addToggle((t) =>
            t.setValue(p.settings.readWebsitesLocally).onChange((v) => void p.save({ readWebsitesLocally: v })),
          ),
      },
      linesRow(
        ctx,
        tr("setExtra"),
        tr("setExtraDesc"),
        tr("setExtraPlaceholder"),
        "extraProperties",
        (text) => readExtraProperties(text, ownFieldNames(p.noteFormat())).hints,
      ),
      processorRow(ctx),
      {
        name: tr("setInstant"),
        desc: tr("setInstantDesc"),
        visible: () => {
          const r = p.processorInfo().ready;
          return (r.claude || r.github) && p.settings.processor !== "ai" && p.settings.processor !== "none";
        },
        render: (s) =>
          s.addToggle((t) =>
            t.setValue(p.settings.instantFirstVersion).onChange((v) => void p.save({ instantFirstVersion: v })),
          ),
      },
      secretRow(ctx, CLAUDE_TOKEN_ID, tr("setClaudeToken"), tr("setClaudeTokenDesc"), "sk-ant-oat01-…"),
      {
        name: tr("setRoutineId"),
        desc: tr("setRoutineIdDesc"),
        render: (s) =>
          s.addText((t) =>
            t
              .setPlaceholder("trig_…")
              .setValue(p.settings.routine === DEFAULT_ROUTINE ? "" : p.settings.routine)
              .onChange(async (v) => {
                const id = v.trim();
                if (id && !routineValid(id)) return;
                await p.save({ routine: id || DEFAULT_ROUTINE });
                ctx.refresh();
              }),
          ),
      },
      secretRow(ctx, GITHUB_TOKEN_ID, tr("setGithubToken"), tr("setGithubTokenDesc"), "github_pat_…"),
      {
        name: tr("setRepo"),
        desc: tr("setRepoDesc"),
        render: (s) =>
          s.addText((t) =>
            t
              .setPlaceholder(tr("setRepoPlaceholder"))
              .setValue(p.settings.repo === DEFAULT_REPO ? "" : p.settings.repo)
              .onChange(async (v) => {
                await p.save({ repo: v.trim() || DEFAULT_REPO });
                ctx.refresh();
              }),
          ),
      },
      {
        name: tr("setOpenJobs"),
        visible: () => p.settings.jobs.length > 0,
        render: (s) => {
          s.setDesc(tr("setOpenJobsDesc", { n: p.settings.jobs.length }));
          s.addButton((b) =>
            b.setButtonText(tr("setRemoveAll")).onClick(async () => {
              await p.save({ jobs: [] });
              s.settingEl.hide();
            }),
          );
        },
      },
      syncRow(ctx),
    ],
  };
}
