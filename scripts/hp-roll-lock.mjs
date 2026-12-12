import { isCharacter, MODULE_ID, setting, warn } from "./util.mjs";

const rolls = new Map();
const boundButtons = new WeakSet();

function lockControls(root) {
  const button = root.querySelector('button[data-action="rollHitPoints"]');
  if ( button ) {
    button.disabled = true;
    button.dataset.tooltip = "The first hit point roll is kept.";
  }
  const value = root.querySelector('input[name="value"]');
  if ( value ) value.readOnly = true;
  root.querySelector('[name="useAverage"]')?.setAttribute("disabled", "");
}

function remember(key, total) {
  try { sessionStorage.setItem(key, String(total)); } catch { /* Keep the in-memory result. */ }
}

function recalled(key) {
  try {
    const saved = Number(sessionStorage.getItem(key));
    if ( Number.isInteger(saved) && saved > 0 ) return saved;
  } catch { /* Browser storage may be unavailable. */ }
  return null;
}

async function applyRoll(flow, root, total) {
  if ( flow.advancement.value[flow.level] === total ) return;
  try {
    await flow.advancement.apply(flow.level, { [flow.level]: total });
    if ( root.isConnected ) flow.render();
  } catch (err) {
    warn("Could not apply the locked hit point roll", err);
    ui.notifications.error("PC History could not apply the HP roll. Reopen the advancement to try applying it again.");
  }
}

function onRender(flow, root) {
  const actor = flow.manager?.actor ?? flow.options?.manager?.actor;
  if ( !isCharacter(actor) || actor.isToken || !setting("lockHitPointRolls") ) return;
  const { advancement, level } = flow;
  const item = advancement?.item;
  if ( !item || !Number.isInteger(level) || (level === 1 && item.isOriginalClass) ) return;
  const key = JSON.stringify([MODULE_ID, game.world.id, actor.id, item.system.identifier || item.id, level]);
  const prior = rolls.get(key) ?? recalled(key);
  if ( prior ) {
    lockControls(root);
    Promise.resolve(prior).then(total => {
      if ( total ) return applyRoll(flow, root, total);
    });
    return;
  }

  const button = root.querySelector('button[data-action="rollHitPoints"]');
  if ( !button || boundButtons.has(button) ) return;
  boundButtons.add(button);
  // Capture the click before Foundry dispatches the built-in advancement action.
  button.addEventListener("click", async event => {
    event.preventDefault();
    event.stopImmediatePropagation();
    if ( rolls.has(key) || recalled(key) ) return onRender(flow, root);
    lockControls(root);
    const pending = Promise.resolve().then(() => advancement.actor.rollClassHitPoints(item))
      .then(result => Number.isInteger(result?.total) && result.total > 0 ? result.total : null)
      .catch(err => {
        warn("Could not roll hit points", err);
        ui.notifications.error("PC History could not roll hit points.");
        return null;
      });
    rolls.set(key, pending);
    const total = await pending;
    if ( total === null ) {
      rolls.delete(key);
      if ( root.isConnected ) flow.render();
      return;
    }
    rolls.set(key, total);
    remember(key, total);
    await applyRoll(flow, root, total);
  }, { capture: true });
}

export function registerHitPointRollLock() {
  Hooks.on("renderHitPointsFlow", (flow, root) => onRender(flow, root));
}
