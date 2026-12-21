/* 小笺待办 · 本地优先的轻量清单
 * 无依赖、无构建、无网络请求。数据只写入当前浏览器的 localStorage。
 */
(() => {
  "use strict";

  const STORAGE_KEY = "xiaojian.todo.v1"; 
  const STORAGE_VERSION = 1;
  const MAX_LENGTH = 80;
  const VALID_FILTERS = new Set(["all", "active", "done"]);
  const FILTER_NAMES = { all: "全部", active: "进行中", done: "已完成" };
  const SVG_NS = "http://www.w3.org/2000/svg";

  const refs = {
    notebook: document.querySelector(".notebook"),
    weekday: document.querySelector("#today-weekday"),
    date: document.querySelector("#today-date"),
    progressLabel: document.querySelector("#progress-label"),
    progressTrack: document.querySelector(".progress-track"),
    progressFill: document.querySelector("#progress-fill"),
    progressCaption: document.querySelector("#progress-caption"),
    form: document.querySelector("#todo-form"),
    input: document.querySelector("#todo-input"),
    inputWrap: document.querySelector(".input-wrap"),
    inputError: document.querySelector("#input-error"),
    filterButtons: Array.from(document.querySelectorAll(".filter-button")),
    clearButton: document.querySelector("#clear-completed"),
    list: document.querySelector("#todo-list"),
    empty: document.querySelector("#empty-state"),
    emptyTitle: document.querySelector("#empty-title"),
    emptyCopy: document.querySelector("#empty-copy"),
    itemsSummary: document.querySelector("#items-summary"),
    storageNote: document.querySelector("#storage-note"),
    storageNoteText: document.querySelector("#storage-note-text"),
    liveStatus: document.querySelector("#live-status"),
    focusComposerButtons: Array.from(document.querySelectorAll("[data-focus-composer]")),
  };

  let storageAvailable = canUseStorage();
  let todos = loadTodos();
  let filter = "all";
  let editingId = null;
  let editDraft = "";
  let editError = "";
  let enteringTodoId = null;

  function canUseStorage() {
    try {
      const probeKey = `${STORAGE_KEY}.probe`;
      window.localStorage.setItem(probeKey, "1");
      window.localStorage.removeItem(probeKey);
      return true;
    } catch (error) {
      return false;
    }
  }

  function makeId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return `task-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function loadTodos() {
    if (!storageAvailable) {
      return [];
    }

    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return [];
      }

      const parsed = JSON.parse(raw);
      const source = Array.isArray(parsed)
        ? parsed
        : parsed && Array.isArray(parsed.todos)
          ? parsed.todos
          : [];
      const usedIds = new Set();
      const result = [];

      for (const candidate of source.slice(0, 1000)) {
        const todo = normalizeTodo(candidate);
        if (!todo) {
          continue;
        }
        if (usedIds.has(todo.id)) {
          todo.id = makeId();
        }
        usedIds.add(todo.id);
        result.push(todo);
      }
      return result;
    } catch (error) {
      return [];
    }
  }

  function normalizeTodo(candidate) {
    if (!candidate || typeof candidate !== "object") {
      return null;
    }

    const text =
      typeof candidate.text === "string"
                ? candidate.text.replace(/[\u200B-\u200D\u2060]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_LENGTH)
        : "";
    if (!text) {
      return null;
    }

    const validId =
      typeof candidate.id === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(candidate.id);

    return {
      id: validId ? candidate.id : makeId(),
      text,
      done: candidate.done === true,
      createdAt: Number.isFinite(candidate.createdAt) ? candidate.createdAt : Date.now(),
    };
  }

  function persistTodos() {
    if (!storageAvailable) {
      return false;
    }

    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: STORAGE_VERSION, todos }),
      );
      return true;
    } catch (error) {
      storageAvailable = false;
      return false;
    }
  }

  function announce(message) {
    refs.liveStatus.textContent = "";
    window.setTimeout(() => {
      refs.liveStatus.textContent = message;
    }, 30);
  }

  function renderDate() {
    const now = new Date();
    try {
      refs.weekday.textContent = new Intl.DateTimeFormat("zh-CN", {
        weekday: "long",
      }).format(now);
      refs.date.textContent = new Intl.DateTimeFormat("zh-CN", {
        month: "long",
        day: "numeric",
      }).format(now);
    } catch (error) {
      const weekdays = ["星期日", "星期一", "星期二", "星期三", "星期四", "星期五", "星期六"];
      refs.weekday.textContent = weekdays[now.getDay()];
      refs.date.textContent = `${now.getMonth() + 1}月${now.getDate()}日`;
    }
  }

  function createIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M4 6h12M8 6V4h4v2m-6 0 1 10h6l1-10M9 9v4m2-4v4");
    svg.appendChild(path);
    return svg;
  }

  function createEditIcon() {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 20 20");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("d", "M4 15.5h3.2l8.3-8.3-3.2-3.2L4 12.3v3.2Zm7.5-10.5 3.2 3.2M4 18h12");
    svg.appendChild(path);
    return svg;
  }

  function createEditForm(todo) {
    const form = document.createElement("form");
    form.className = "task-edit-form";
    form.noValidate = true;
    form.setAttribute("aria-label", `编辑待办：${todo.text}`);

    const input = document.createElement("input");
    input.type = "text";
    input.className = "task-edit-input";
    input.dataset.action = "edit-input";
    input.value = editDraft;
    input.maxLength = MAX_LENGTH;
    input.autocomplete = "off";
    input.setAttribute("aria-label", `编辑待办：${todo.text}`);
    input.setAttribute("aria-describedby", "task-edit-error");

    const error = document.createElement("p");
    error.className = "task-edit-error";
    error.id = "task-edit-error";
    error.setAttribute("role", "alert");
    error.hidden = !editError;
    error.textContent = editError;
    if (editError) {
      input.setAttribute("aria-invalid", "true");
    }

    const actions = document.createElement("span");
    actions.className = "task-edit-actions";

    const save = document.createElement("button");
    save.type = "submit";
    save.className = "task-edit-save";
    save.dataset.action = "edit-save";
    save.textContent = "保存";

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "task-edit-cancel";
    cancel.dataset.action = "edit-cancel";
    cancel.textContent = "取消";

    actions.append(save, cancel);
    form.append(input, actions, error);
    return form;
  }

  function createTaskElement(todo, index) {
    const item = document.createElement("li");
    const isEditing = todo.id === editingId;
    const isEntering = todo.id === enteringTodoId;
    item.className = [
      "task-item",
      todo.done ? "is-done" : "",
      isEditing ? "is-editing" : "",
      isEntering ? "is-new" : "",
    ]
      .filter(Boolean)
      .join(" ");
    item.dataset.id = todo.id;
    if (isEntering) {
      item.style.animationDelay = `${Math.min(index, 6) * 34}ms`;
    }

    if (isEditing) {
      item.appendChild(createEditForm(todo));
      return item;
    }

    const toggle = document.createElement("input");
    toggle.type = "checkbox";
    toggle.className = "task-toggle";
    toggle.id = `todo-${todo.id}`;
    toggle.checked = todo.done;
    toggle.dataset.action = "toggle";
    toggle.setAttribute(
      "aria-label",
      `${todo.done ? "恢复为进行中" : "标记为已完成"}：${todo.text}`,
    );

    const label = document.createElement("label");
    label.className = "task-text";
    label.htmlFor = toggle.id;
    label.textContent = todo.text;

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "task-delete";
    remove.dataset.action = "delete";
    remove.title = "删除";
    remove.setAttribute("aria-label", `删除待办：${todo.text}`);
    remove.appendChild(createIcon());

    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "task-edit";
    edit.dataset.action = "edit";
    edit.title = "编辑";
    edit.setAttribute("aria-label", `编辑待办：${todo.text}`);
    edit.appendChild(createEditIcon());

    item.append(toggle, label, edit, remove);
    return item;
  }

  function getVisibleTodos() {
    if (filter === "active") {
      return todos.filter((todo) => !todo.done);
    }
    if (filter === "done") {
      return todos.filter((todo) => todo.done);
    }
    return todos;
  }

  function renderEmptyState(total, active, done) {
    if (total === 0) {
      refs.emptyTitle.textContent = "清单还是空的";
      refs.emptyCopy.textContent = "写下今天想完成的一件小事，让这张纸有一个开头。";
    } else if (filter === "active" && active === 0) {
      refs.emptyTitle.textContent = "进行中的事项已清空";
      refs.emptyCopy.textContent = "今天的清单都完成了。可以切换到“已完成”回顾，或再添加一件新的事。";
    } else if (filter === "done" && done === 0) {
      refs.emptyTitle.textContent = "还没有完成的事项";
      refs.emptyCopy.textContent = "完成一项待办后，它会带着勾选记录出现在这里。";
    }
  }

  function render() {
    renderDate();

    const total = todos.length;
    const done = todos.filter((todo) => todo.done).length;
    const active = total - done;
    const percent = total === 0 ? 0 : Math.round((done / total) * 100);
    const visible = getVisibleTodos();
    let focusedTodoId = null;
    let focusedAction = null;
    if (
      document.activeElement &&
      document.activeElement.matches &&
      document.activeElement.matches(".task-toggle, .task-edit-input")
    ) {
      focusedTodoId =
        document.activeElement.closest(".task-item")?.dataset.id || null;
      focusedAction = document.activeElement.dataset.action || null;
    }

    const fragment = document.createDocumentFragment();
    visible.forEach((todo, index) => fragment.appendChild(createTaskElement(todo, index)));
    enteringTodoId = null;
    refs.list.replaceChildren(fragment);
    refs.list.hidden = visible.length === 0;
    refs.empty.hidden = visible.length !== 0;
    if (visible.length === 0) {
      renderEmptyState(total, active, done);
    }

    refs.progressLabel.textContent = `${done} / ${total}`;
    refs.progressFill.style.width = `${percent}%`;
    refs.progressTrack.setAttribute("aria-valuenow", String(percent));
    refs.progressTrack.setAttribute(
      "aria-valuetext",
      total === 0 ? "清单为空" : `已完成 ${done} 项，共 ${total} 项`,
    );
    refs.notebook.classList.toggle("is-complete", total > 0 && done === total);

    if (total === 0) {
      refs.progressCaption.textContent = "清单还是空的，先写下一件小事。";
    } else if (done === total) {
      refs.progressCaption.textContent = "全部完成，今天的清单可以安心合上了。";
    } else {
      refs.progressCaption.textContent = `已完成 ${done} 项，还剩 ${active} 项`;
    }

    for (const button of refs.filterButtons) {
      const name = button.dataset.filter;
      const isActive = name === filter;
      button.classList.toggle("is-active", isActive);
      button.setAttribute("aria-pressed", String(isActive));
      const count = button.querySelector(".filter-count");
      if (count) {
        count.textContent =
          name === "active" ? String(active) : name === "done" ? String(done) : String(total);
      }
    }

    refs.clearButton.disabled = done === 0;
    refs.itemsSummary.textContent = total === 0 ? "共 0 项" : `共 ${total} 项 · ${done} 项已完成`;
    refs.storageNote.classList.toggle("is-warning", !storageAvailable);
    refs.storageNoteText.textContent = storageAvailable
      ? "已自动保存在本机"
      : "本地保存不可用，修改可能不会保留";
    refs.storageNote.title = storageAvailable
      ? "清单保存在当前浏览器的本地存储中，不会上传。"
      : "浏览器当前禁止写入本地存储，请勿关闭页面，否则本次修改可能丢失。";

    if (focusedTodoId) {
      const focusedItem = Array.from(refs.list.querySelectorAll(".task-item")).find(
        (item) => item.dataset.id === focusedTodoId,
      );
      const replacement = focusedItem?.querySelector(
        focusedAction === "edit-input" ? ".task-edit-input" : ".task-toggle",
      );
      if (replacement) {
        replacement.focus({ preventScroll: true });
        if (replacement instanceof HTMLInputElement && focusedAction === "edit-input") {
          const end = replacement.value.length;
          replacement.setSelectionRange(end, end);
        }
      } else {
        const activeFilter = refs.filterButtons.find(
          (button) => button.dataset.filter === filter,
        );
        activeFilter?.focus({ preventScroll: true });
      }
    }
  }

  function showInputError(message) {
    refs.inputError.textContent = message;
    refs.inputError.hidden = false;
    refs.inputWrap.classList.add("has-error");
    refs.input.setAttribute("aria-invalid", "true");
  }

  function clearInputError() {
    if (refs.inputError.hidden) {
      return;
    }
    refs.inputError.textContent = "";
    refs.inputError.hidden = true;
    refs.inputWrap.classList.remove("has-error");
    refs.input.removeAttribute("aria-invalid");
  }

  function focusTaskControl(id, selector) {
    const item = Array.from(refs.list.querySelectorAll(".task-item")).find(
      (entry) => entry.dataset.id === id,
    );
    item?.querySelector(selector)?.focus({ preventScroll: true });
  }

  function beginEdit(id) {
    const todo = todos.find((entry) => entry.id === id);
    if (!todo) {
      return;
    }
    editingId = id;
    editDraft = todo.text;
    editError = "";
    render();
    focusTaskControl(id, ".task-edit-input");
  }

  function cancelEdit() {
    if (editingId === null) {
      return;
    }
    const previousId = editingId;
    editingId = null;
    editDraft = "";
    editError = "";
    render();
    focusTaskControl(previousId, ".task-edit");
    announce("已取消编辑。");
  }

  function commitEdit(id) {
    const todo = todos.find((entry) => entry.id === id);
    if (!todo) {
      return;
    }
        const text = editDraft.replace(/[\u200B-\u200D\u2060]/g, "").replace(/\s+/g, " ").trim();

    if (!text) {
      editError = "待办内容不能为空，写清楚一件具体的小事。";
      render();
      focusTaskControl(id, ".task-edit-input");
      return;
    }
    if (text.length > MAX_LENGTH) {
      editError = `一项待办最多写 ${MAX_LENGTH} 个字符，试着把它说得更简短。`;
      render();
      focusTaskControl(id, ".task-edit-input");
      return;
    }

    const changed = text !== todo.text;
    editingId = null;
    editDraft = "";
    editError = "";
    if (changed) {
      todo.text = text;
      persistTodos();
    }
    render();
    focusTaskControl(id, ".task-edit");
    announce(changed ? `已修改待办：${text}` : "待办内容没有变化。");
  }

  function addTodo() {
        const text = refs.input.value.replace(/[\u200B-\u200D\u2060]/g, "").replace(/\s+/g, " ").trim();

    if (!text) {
      showInputError("先写下一件具体的小事，再点添加。");
      refs.input.focus();
      return;
    }
    if (text.length > MAX_LENGTH) {
      showInputError(`一项待办最多写 ${MAX_LENGTH} 个字符，试着把它说得更简短。`);
      refs.input.focus();
      return;
    }

    const todo = { id: makeId(), text, done: false, createdAt: Date.now() };
    editingId = null;
    editDraft = "";
    editError = "";
    enteringTodoId = todo.id;
    todos.unshift(todo);
    const saved = persistTodos();
    filter = "all";
    refs.input.value = "";
    clearInputError();
    render();
    refs.input.focus();
    announce(saved ? `已添加待办：${text}` : `已添加待办：${text}。当前无法保存到浏览器。`);
  }

  function toggleTodo(id, checked) {
    const todo = todos.find((entry) => entry.id === id);
    if (!todo) {
      return;
    }
    todo.done = checked;
    persistTodos();
    render();
    announce(`“${todo.text}”已${checked ? "标记为完成" : "恢复为进行中"}。`);
  }

  function deleteTodo(id) {
    const index = todos.findIndex((entry) => entry.id === id);
    if (index === -1) {
      return;
    }
    const [removed] = todos.splice(index, 1);
    if (editingId === id) {
      editingId = null;
      editDraft = "";
      editError = "";
    }
    persistTodos();
    render();
    refs.filterButtons
      .find((button) => button.dataset.filter === filter)
      ?.focus({ preventScroll: true });
    announce(`已删除待办：${removed.text}。`);
  }

  function clearCompleted() {
    const removedCount = todos.filter((todo) => todo.done).length;
    if (removedCount === 0) {
      return;
    }
    editingId = null;
    editDraft = "";
    editError = "";
    todos = todos.filter((todo) => !todo.done);
    persistTodos();
    render();
    refs.input.focus();
    announce(`已清理 ${removedCount} 项已完成待办。`);
  }

  function setFilter(nextFilter) {
    if (!VALID_FILTERS.has(nextFilter) || nextFilter === filter) {
      return;
    }
    editingId = null;
    editDraft = "";
    editError = "";
    filter = nextFilter;
    render();
    announce(`已切换到${FILTER_NAMES[filter]}视图。`);
  }

  refs.form.addEventListener("submit", (event) => {
    event.preventDefault();
    addTodo();
  });

  refs.input.addEventListener("input", () => {
    if (!refs.inputError.hidden && refs.input.value.trim()) {
      clearInputError();
    }
  });

  refs.list.addEventListener("change", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.dataset.action !== "toggle") {
      return;
    }
    const item = target.closest(".task-item");
    if (item?.dataset.id) {
      toggleTodo(item.dataset.id, target.checked);
    }
  });

  refs.list.addEventListener("input", (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement) || target.dataset.action !== "edit-input") {
      return;
    }
    editDraft = target.value;
    if (editError) {
      editError = "";
      target.removeAttribute("aria-invalid");
      const error = target.closest(".task-edit-form")?.querySelector(".task-edit-error");
      if (error) {
        error.textContent = "";
        error.hidden = true;
      }
    }
  });

  refs.list.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || !form.matches(".task-edit-form")) {
      return;
    }
    event.preventDefault();
    const item = form.closest(".task-item");
    if (item?.dataset.id) {
      commitEdit(item.dataset.id);
    }
  });

  refs.list.addEventListener("keydown", (event) => {
    if (
      event.key === "Escape" &&
      event.target instanceof HTMLInputElement &&
      event.target.dataset.action === "edit-input"
    ) {
      event.preventDefault();
      cancelEdit();
    }
  });

  refs.list.addEventListener("click", (event) => {
    const target = event.target instanceof Element
      ? event.target.closest(
          "button[data-action='edit'], button[data-action='edit-cancel'], button[data-action='delete']",
        )
      : null;
    if (!target) {
      return;
    }
    if (target.dataset.action === "edit-cancel") {
      event.preventDefault();
      cancelEdit();
      return;
    }
    const item = target.closest(".task-item");
    if (item?.dataset.id) {
      if (target.dataset.action === "edit") {
        beginEdit(item.dataset.id);
      } else {
        deleteTodo(item.dataset.id);
      }
    }
  });

  refs.clearButton.addEventListener("click", clearCompleted);

  for (const button of refs.filterButtons) {
    button.addEventListener("click", () => setFilter(button.dataset.filter || "all"));
  }

  for (const button of refs.focusComposerButtons) {
    button.addEventListener("click", () => {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      refs.input.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "center",
      });
      refs.input.focus({ preventScroll: true });
    });
  }

  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY) {
      return;
    }
    editingId = null;
    editDraft = "";
    editError = "";
    todos = loadTodos();
    render();
  });

  render();
  window.setInterval(renderDate, 60_000);
})();
