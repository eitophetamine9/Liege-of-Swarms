import type { AssetBundle } from "./assets.js";
import type { SoundManager } from "./audio.js";
import { spriteKeyForHeraldPortrait, type HeraldMood } from "./sprites_map.js";

const TUTORIAL_DONE_KEY = "liege_tutorial_done_v1";

export interface TutorialContextState {
  mode: "base" | "layout" | "raid";
  modalOpen: boolean;
  contextOpen: boolean;
  resultOpen: boolean;
  canBuildTokenVault: boolean;
  canBuildAny: boolean;
  canUpgradeAny: boolean;
}

export interface TutorialOptions {
  host: HTMLElement;
  bundle: AssetBundle;
  sfx: SoundManager;
  getState: () => TutorialContextState;
  getReducedMotion: () => boolean;
}

type StepId =
  | "welcome"
  | "open_shop"
  | "build_vault"
  | "upgrade_building"
  | "enter_raid"
  | "deploy_troops"
  | "graduation";

const STEP_ORDER: StepId[] = [
  "welcome",
  "open_shop",
  "build_vault",
  "upgrade_building",
  "enter_raid",
  "deploy_troops",
  "graduation",
];

function safeGet(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, val: string): void {
  try {
    localStorage.setItem(key, val);
  } catch {
  }
}

function createContinueTriangle(): SVGSVGElement {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 14 10");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "10");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("class", "undertale-continue-tri");
  const poly = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
  poly.setAttribute("points", "1,1 13,1 7,9");
  poly.setAttribute("fill", "#ffffff");
  svg.append(poly);
  return svg;
}

export class TutorialController {
  private readonly host: HTMLElement;
  private readonly bundle: AssetBundle;
  private readonly sfx: SoundManager;
  private readonly getState: () => TutorialContextState;
  private readonly getReducedMotion: () => boolean;

  private active = false;
  private stepIndex = 0;
  private lineIndex = 0;
  private lines: string[] = [];
  private revealedChars = 0;
  private typing = false;
  private typeTimer: number | null = null;
  private talkToggleCount = 0;
  private troopsDeployedInRaid = false;
  private baseMood: HeraldMood = "idle";
  private spotlightEl: Element | null = null;

  private boxEl: HTMLElement | null = null;
  private portraitImg: HTMLImageElement | null = null;
  private speakerEl: HTMLElement | null = null;
  private objectiveEl: HTMLElement | null = null;
  private textEl: HTMLElement | null = null;
  private promptWrapEl: HTMLElement | null = null;
  private actionBtnEl: HTMLButtonElement | null = null;

  constructor(options: TutorialOptions) {
    this.host = options.host;
    this.bundle = options.bundle;
    this.sfx = options.sfx;
    this.getState = options.getState;
    this.getReducedMotion = options.getReducedMotion;
    this.buildDom();
  }

  private buildDom(): void {
    const box = document.createElement("div");
    box.className = "undertale-box";
    box.setAttribute("role", "region");
    box.setAttribute("aria-label", "Archivist Vex Tutorial Dialogue");

    const topBar = document.createElement("div");
    topBar.className = "undertale-topbar";

    const metaWrap = document.createElement("div");
    metaWrap.className = "undertale-meta";

    const speaker = document.createElement("span");
    speaker.className = "undertale-speaker";
    speaker.textContent = "ARCHIVIST VEX";

    const objective = document.createElement("span");
    objective.className = "undertale-objective";
    metaWrap.append(speaker, objective);

    const topActions = document.createElement("div");
    topActions.className = "undertale-top-actions";

    const actionBtn = document.createElement("button");
    actionBtn.type = "button";
    actionBtn.className = "undertale-btn undertale-btn-next hidden";
    actionBtn.textContent = "NEXT";
    actionBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.handleAdvanceButton();
    });

    const skipBtn = document.createElement("button");
    skipBtn.type = "button";
    skipBtn.className = "undertale-btn undertale-btn-skip";
    skipBtn.textContent = "SKIP TUTORIAL";
    skipBtn.addEventListener("click", (ev) => {
      ev.stopPropagation();
      this.skip();
    });

    topActions.append(actionBtn, skipBtn);
    topBar.append(metaWrap, topActions);

    const body = document.createElement("div");
    body.className = "undertale-body";

    const portraitFrame = document.createElement("div");
    portraitFrame.className = "undertale-portrait-frame";
    const img = document.createElement("img");
    img.alt = "Archivist Vex portrait";
    img.className = "pixelated undertale-portrait-img";
    portraitFrame.append(img);

    const textCol = document.createElement("div");
    textCol.className = "undertale-text-col";

    const textEl = document.createElement("div");
    textEl.className = "undertale-text";
    textEl.setAttribute("aria-live", "polite");

    const promptWrap = document.createElement("div");
    promptWrap.className = "undertale-prompt-wrap";
    const promptHint = document.createElement("span");
    promptHint.className = "undertale-prompt-hint";
    promptHint.textContent = "Click or Space";
    promptWrap.append(promptHint, createContinueTriangle());

    textCol.append(textEl, promptWrap);
    body.append(portraitFrame, textCol);

    box.append(topBar, body);

    box.addEventListener("click", () => {
      this.handleDialogueBoxClick();
    });

    this.host.replaceChildren(box);
    this.boxEl = box;
    this.portraitImg = img;
    this.speakerEl = speaker;
    this.objectiveEl = objective;
    this.textEl = textEl;
    this.promptWrapEl = promptWrap;
    this.actionBtnEl = actionBtn;
    this.setPortrait("idle");
  }

  private resolvePortraitPath(mood: HeraldMood): string {
    const key = spriteKeyForHeraldPortrait(mood);
    const sp =
      this.bundle.sprites.get(key) ??
      this.bundle.sprites.get(spriteKeyForHeraldPortrait("idle")) ??
      this.bundle.sprites.get("building.core");
    return sp ? `./${sp.entry.path}` : "./assets/sprites/building_core.png";
  }

  private setPortrait(mood: HeraldMood): void {
    if (!this.portraitImg) {
      return;
    }
    const nextSrc = this.resolvePortraitPath(mood);
    if (this.portraitImg.dataset.currentSrc !== nextSrc) {
      this.portraitImg.dataset.currentSrc = nextSrc;
      this.portraitImg.src = nextSrc;
    }
  }

  private stopTypewriter(): void {
    if (this.typeTimer !== null) {
      window.clearTimeout(this.typeTimer);
      this.typeTimer = null;
    }
    this.typing = false;
  }

  private clearSpotlight(): void {
    if (this.spotlightEl) {
      this.spotlightEl.classList.remove("tutorial-spotlight");
      this.spotlightEl = null;
    }
  }

  private applySpotlight(selector: string | null): void {
    this.clearSpotlight();
    if (!this.active || !selector) {
      return;
    }
    const el = document.querySelector(selector);
    if (el) {
      el.classList.add("tutorial-spotlight");
      this.spotlightEl = el;
    }
  }

  private currentStep(): StepId {
    return STEP_ORDER[this.stepIndex] ?? "graduation";
  }

  private currentLineText(): string {
    return this.lines[this.lineIndex] ?? "";
  }

  private startLine(): void {
    this.stopTypewriter();
    const full = this.currentLineText();
    this.talkToggleCount = 0;
    if (this.getReducedMotion() || full.length === 0) {
      this.revealedChars = full.length;
      this.typing = false;
      if (this.textEl) {
        this.textEl.textContent = full;
      }
      this.setPortrait(this.baseMood);
      this.syncPromptVisibility();
      return;
    }

    this.revealedChars = 0;
    this.typing = true;
    if (this.textEl) {
      this.textEl.textContent = "";
    }
    this.syncPromptVisibility();

    const tick = (): void => {
      if (!this.active || !this.typing) {
        return;
      }
      const target = this.currentLineText();
      if (this.revealedChars >= target.length) {
        this.typing = false;
        this.typeTimer = null;
        this.setPortrait(this.baseMood);
        this.syncPromptVisibility();
        return;
      }
      const ch = target.charAt(this.revealedChars);
      this.revealedChars += 1;
      if (this.textEl) {
        this.textEl.textContent = target.slice(0, this.revealedChars);
      }
      if (/\S/.test(ch) && ch !== "*") {
        this.sfx.playDialogueBlip();
        this.talkToggleCount += 1;
        if (this.baseMood !== "excited") {
          this.setPortrait(this.talkToggleCount % 2 === 1 ? "talk" : "idle");
        } else {
          this.setPortrait("excited");
        }
      }
      const delay = ch === "." || ch === "!" || ch === "?" ? 95 : ch === "," ? 55 : 24;
      this.typeTimer = window.setTimeout(tick, delay);
    };

    this.typeTimer = window.setTimeout(tick, 30);
  }

  private finishCurrentLineInstant(): void {
    this.stopTypewriter();
    const full = this.currentLineText();
    this.revealedChars = full.length;
    if (this.textEl) {
      this.textEl.textContent = full;
    }
    this.setPortrait(this.baseMood);
    this.syncPromptVisibility();
  }

  private isDialogueOnlyStep(): boolean {
    const step = this.currentStep();
    return step === "welcome" || step === "graduation";
  }

  private canFallbackContinue(): boolean {
    const step = this.currentStep();
    const st = this.getState();
    if (step === "welcome" || step === "graduation") {
      return true;
    }
    if (step === "build_vault" && !st.canBuildAny) {
      return true;
    }
    if (step === "upgrade_building" && !st.canUpgradeAny) {
      return true;
    }
    if (step === "deploy_troops" && this.troopsDeployedInRaid) {
      return true;
    }
    return false;
  }

  private syncPromptVisibility(): void {
    const moreLines = this.lineIndex < this.lines.length - 1;
    const showContinue = !this.typing && (moreLines || this.canFallbackContinue());
    if (this.promptWrapEl) {
      this.promptWrapEl.classList.toggle("hidden", !showContinue);
    }
    if (this.actionBtnEl) {
      const step = this.currentStep();
      if (this.typing) {
        this.actionBtnEl.classList.add("hidden");
      } else if (step === "graduation" && !moreLines) {
        this.actionBtnEl.textContent = "FINISH";
        this.actionBtnEl.classList.remove("hidden");
      } else if (moreLines || this.canFallbackContinue()) {
        this.actionBtnEl.textContent = this.isDialogueOnlyStep() ? "NEXT" : "CONTINUE";
        this.actionBtnEl.classList.remove("hidden");
      } else {
        this.actionBtnEl.classList.add("hidden");
      }
    }
  }

  private loadStep(idx: number): void {
    this.stepIndex = Math.max(0, Math.min(STEP_ORDER.length - 1, idx));
    this.lineIndex = 0;
    const step = this.currentStep();
    const st = this.getState();
    const stepNum = this.stepIndex + 1;
    const total = STEP_ORDER.length;

    if (step === "welcome") {
      this.baseMood = "idle";
      this.lines = [
        "* Greetings, Liege! I am Archivist Vex, keeper of your stronghold.",
        "* Your Core stores and generates Swarm Tokens and Swarm Essence up to your Storage caps.",
        "* Let us raise a vault, strengthen your defenses, and lead your first raid!",
      ];
      this.setObjective(`STEP ${stepNum}/${total} | WELCOME`);
    } else if (step === "open_shop") {
      this.baseMood = "idle";
      this.lines = [
        "* First, click the SHOP button below to inspect Storage, Defenses, Offense, and Walls.",
      ];
      this.setObjective(`STEP ${stepNum}/${total} | OPEN SHOP`);
    } else if (step === "build_vault") {
      this.baseMood = "idle";
      if (st.canBuildTokenVault) {
        this.lines = [
          "* Select Token Vault under Storage, then click open green grass to raise your new vault!",
        ];
      } else if (st.canBuildAny) {
        this.lines = [
          "* Your Token Vaults are already full! Pick any available building in the Shop and place it on open grass.",
        ];
      } else {
        this.lines = [
          "* Your builders are at full capacity right now! Press CONTINUE whenever you are ready to proceed.",
        ];
      }
      this.setObjective(`STEP ${stepNum}/${total} | BUILD A VAULT`);
    } else if (step === "upgrade_building") {
      this.baseMood = "excited";
      if (st.canUpgradeAny) {
        this.lines = [
          "* Splendid placement! Now click any Stone Wall for an instant upgrade (or any building) and press UPGRADE.",
        ];
      } else {
        this.lines = [
          "* Your structures are already maxed or busy! Press CONTINUE to prepare your first campaign raid.",
        ];
      }
      this.setObjective(`STEP ${stepNum}/${total} | UPGRADE A BUILDING`);
    } else if (step === "enter_raid") {
      this.baseMood = "idle";
      this.lines = [
        "* Your stronghold grows stronger! Click ATTACK below and launch Stage 1: Outpost of Thorns.",
      ];
      this.setObjective(`STEP ${stepNum}/${total} | LAUNCH CAMPAIGN RAID`);
    } else if (step === "deploy_troops") {
      this.baseMood = "idle";
      this.troopsDeployedInRaid = false;
      this.lines = [
        "* Time to command your swarm yourself! Pick a Unit from your tray below, then click open grass around the enemy outpost to strike!",
        "* Every placement counts: send frontliners first, then ranged attackers behind them to shatter the Core and ignite the Runes!",
      ];
      this.setObjective(`STEP ${stepNum}/${total} | DEPLOY YOUR SWARM`);
    } else {
      this.baseMood = "excited";
      this.lines = [
        "* Magnificent command, Liege! You have mastered the core rites of the swarm!",
        "* Upgrade your Training Center to unlock new troops, then customize My Army, Saved Recipes, Awakening Chamber, and The Bench.",
        "* Explore the Layout Editor (drag-and-drop) or download a portable .JSON Save anytime in SAVE. Onward to Campaigns and Skirmishes!",
      ];
      this.setObjective(`STEP ${stepNum}/${total} | GRADUATION`);
    }

    this.syncLayoutPosition();
    this.refreshSpotlights();
    this.startLine();
  }

  private setObjective(text: string): void {
    if (this.objectiveEl) {
      this.objectiveEl.textContent = text;
    }
  }

  private handleDialogueBoxClick(): void {
    if (!this.active) {
      return;
    }
    if (this.typing) {
      this.finishCurrentLineInstant();
      return;
    }
    if (this.lineIndex < this.lines.length - 1) {
      this.sfx.play("ui_click", 0.04);
      this.lineIndex += 1;
      this.startLine();
      return;
    }
    if (this.canFallbackContinue()) {
      this.advanceFromButton();
    }
  }

  private handleAdvanceButton(): void {
    if (!this.active) {
      return;
    }
    if (this.typing) {
      this.finishCurrentLineInstant();
      return;
    }
    if (this.lineIndex < this.lines.length - 1) {
      this.sfx.play("ui_click", 0.04);
      this.lineIndex += 1;
      this.startLine();
      return;
    }
    this.advanceFromButton();
  }

  private advanceFromButton(): void {
    const step = this.currentStep();
    if (step === "graduation") {
      this.complete();
      return;
    }
    this.sfx.play("ui_confirm", 0.03);
    this.loadStep(this.stepIndex + 1);
  }

  syncLayoutPosition(): void {
    if (!this.active) {
      document.body.classList.remove("tutorial-modal-active");
      return;
    }
    const st = this.getState();
    const useTop = st.modalOpen || st.contextOpen || st.mode === "layout";
    this.host.classList.toggle("undertale-pos-top", useTop);
    this.host.classList.toggle("undertale-pos-raid", !useTop && st.mode === "raid");
    this.host.classList.toggle("hidden", st.resultOpen);
    document.body.classList.toggle("tutorial-modal-active", st.modalOpen && !st.resultOpen);
  }

  private applySpotlightEl(el: Element | null): void {
    this.clearSpotlight();
    if (el) {
      el.classList.add("tutorial-spotlight");
      this.spotlightEl = el;
    }
  }

  refreshSpotlights(): void {
    if (!this.active) {
      this.clearSpotlight();
      return;
    }
    const step = this.currentStep();
    const st = this.getState();
    if (st.resultOpen) {
      this.clearSpotlight();
      return;
    }
    if (step === "open_shop") {
      this.applySpotlight("#btn-open-shop");
    } else if (step === "build_vault") {
      if (st.modalOpen) {
        const target =
          document.querySelector('[data-tutorial-shop-target="TokenVault"]') ??
          document.querySelector('[data-tutorial-shop-target="any"]');
        this.applySpotlightEl(target);
      } else {
        this.clearSpotlight();
      }
    } else if (step === "upgrade_building") {
      this.applySpotlightEl(document.querySelector('[data-tutorial-upgrade-btn="true"]'));
    } else if (step === "enter_raid") {
      if (st.modalOpen) {
        this.applySpotlight('[data-tutorial-stage="1"]');
      } else {
        this.applySpotlight("#btn-open-attack");
      }
    } else if (step === "deploy_troops") {
      if (!this.troopsDeployedInRaid && st.mode === "raid") {
        this.applySpotlight("#raid-tray-cards");
      } else {
        this.clearSpotlight();
      }
    } else {
      this.clearSpotlight();
    }
    this.syncPromptVisibility();
  }

  maybeAutoStart(): void {
    if (safeGet(TUTORIAL_DONE_KEY) === "1") {
      return;
    }
    this.start();
  }

  replay(): void {
    this.start();
  }

  private start(): void {
    this.active = true;
    this.troopsDeployedInRaid = false;
    this.host.classList.remove("hidden");
    this.loadStep(0);
  }

  skip(): void {
    this.sfx.play("ui_back", 0.03);
    this.complete(false);
  }

  private complete(playConfirm = true): void {
    safeSet(TUTORIAL_DONE_KEY, "1");
    this.stopTypewriter();
    this.clearSpotlight();
    this.active = false;
    this.host.classList.add("hidden");
    document.body.classList.remove("tutorial-modal-active");
    if (playConfirm) {
      this.sfx.play("ui_confirm", 0.03);
    }
  }

  isActive(): boolean {
    return this.active;
  }

  handleKeydown(ev: KeyboardEvent): boolean {
    if (!this.active) {
      return false;
    }
    const st = this.getState();
    if (st.resultOpen) {
      return false;
    }
    const tag = (ev.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
      return false;
    }
    if (ev.key === " " || ev.key === "Enter") {
      const activeEl = document.activeElement;
      if (activeEl instanceof HTMLButtonElement) {
        return false;
      }
      if (st.modalOpen && !this.host.contains(activeEl)) {
        return false;
      }
      if (this.typing || this.lineIndex < this.lines.length - 1 || this.canFallbackContinue()) {
        ev.preventDefault();
        this.handleDialogueBoxClick();
        return true;
      }
    }
    return false;
  }

  onStateChanged(): void {
    if (!this.active) {
      return;
    }
    this.syncLayoutPosition();
    this.refreshSpotlights();
  }

  onShopOpened(): void {
    if (!this.active) {
      return;
    }
    if (this.currentStep() === "open_shop") {
      this.sfx.play("ui_confirm", 0.03);
      this.loadStep(STEP_ORDER.indexOf("build_vault"));
      return;
    }
    this.onStateChanged();
  }

  onBuildingPlaced(): void {
    if (!this.active) {
      return;
    }
    if (this.currentStep() === "build_vault") {
      this.loadStep(STEP_ORDER.indexOf("upgrade_building"));
    }
  }

  onUpgradeAction(): void {
    if (!this.active) {
      return;
    }
    if (this.currentStep() === "upgrade_building") {
      this.loadStep(STEP_ORDER.indexOf("enter_raid"));
    }
  }

  onAttackModalOpened(): void {
    if (!this.active) {
      return;
    }
    this.onStateChanged();
  }

  onRaidEntered(): void {
    if (!this.active) {
      return;
    }
    if (this.currentStep() === "enter_raid" || this.stepIndex < STEP_ORDER.indexOf("deploy_troops")) {
      this.loadStep(STEP_ORDER.indexOf("deploy_troops"));
      return;
    }
    this.onStateChanged();
  }

  onTroopsDeployed(): void {
    if (!this.active) {
      return;
    }
    if (this.currentStep() === "deploy_troops" && !this.troopsDeployedInRaid) {
      this.troopsDeployedInRaid = true;
      this.baseMood = "excited";
      this.lines = [
        "* The swarm charges! Watch the Runic Stone Tablet ignite, then return to your Village (or press CONTINUE) when ready!",
      ];
      this.lineIndex = 0;
      this.setObjective("STEP 6/7 | WATCH THE RAID");
      this.refreshSpotlights();
      this.startLine();
    }
  }

  onReturnedToVillage(): void {
    if (!this.active) {
      return;
    }
    if (this.currentStep() === "deploy_troops") {
      if (this.troopsDeployedInRaid) {
        this.loadStep(STEP_ORDER.indexOf("graduation"));
      } else {
        this.loadStep(STEP_ORDER.indexOf("enter_raid"));
      }
      return;
    }
    this.onStateChanged();
  }
}
