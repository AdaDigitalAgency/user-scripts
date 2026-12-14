// ==UserScript==
// @name         Toggle Non-Updatable Plugins on WordPress Websites
// @name:tr      WordPress Sitelerinde Güncellenemeyen Eklentileri Göster/Gizle
// @namespace    ada-digital-agency
// @version      0.4.2
// @description  Adds a button next to Bulk Actions to toggle plugins that have an update notice without an .update-link, plus a per-plugin link to manually mark others as non-updatable. On Dashboard > Updates, hides the same plugins, disables their checkboxes and adds a per-plugin mark link.
// @description:tr Toplu İşlemler'in yanına, güncelleme bildirimi olup .update-link bağlantısı olmayan eklentileri gösterip gizleyen bir düğme ekler. Diğer eklentileri elle güncellenemez olarak işaretlemek için her eklentiye bir bağlantı ekler. Pano > Güncellemeler sayfasında aynı eklentileri gizler, onay kutularını devre dışı bırakır ve her eklentiye işaretleme bağlantısı ekler.
// @match        *://*/*wp-admin/plugins.php*
// @match        *://*/*wp-admin/network/plugins.php*
// @match        *://*/*wp-admin/update-core.php*
// @match        *://*/*wp-admin/network/update-core.php*
// @run-at       document-idle
// @grant        none
// @license MIT
// @downloadURL https://update.greasyfork.org/scripts/597112/Toggle%20Non-Updatable%20Plugins%20on%20WordPress%20Websites.user.js
// @updateURL https://update.greasyfork.org/scripts/597112/Toggle%20Non-Updatable%20Plugins%20on%20WordPress%20Websites.meta.js
// ==/UserScript==

(() => {
	'use strict';

	const HIDDEN_CLASS = 'ada-hidden-plugin';
	const MARK_CLASS = 'ada-mark-non-updatable';
	const STORAGE_KEY_ACTIVE = 'ada_hide_non_updatable';
	const STORAGE_KEY_ACTIVE_CORE = 'ada_hide_non_updatable_core';
	const STORAGE_KEY_MANUAL = 'ada_manual_non_updatable_plugins';
	const STORAGE_KEY_AUTO = 'ada_auto_non_updatable_plugins';

	/**
	 * Reads a set of plugin slugs from storage.
	 *
	 * @param {string} key Storage key.
	 * @return {Set<string>} Set of plugin slugs.
	 */
	const loadSet = (key) => {
		try {
			return new Set(JSON.parse(localStorage.getItem(key)) || []);
		} catch {
			return new Set();
		}
	};

	/**
	 * Persists a set of plugin slugs.
	 *
	 * @param {string} key Storage key.
	 * @param {Set<string>} set Set of plugin slugs.
	 */
	const saveSet = (key, set) => {
		localStorage.setItem(key, JSON.stringify([...set]));
	};

	/**
	 * Toggles visibility of plugins that cannot be updated with one click,
	 * combining automatic detection with a manual per-plugin override.
	 */
	class NonUpdatableToggle {
		constructor() {
			this.list = document.getElementById('the-list');
			this.hidden = localStorage.getItem(STORAGE_KEY_ACTIVE) === '1';
			this.manual = loadSet(STORAGE_KEY_MANUAL);
			this.auto = loadSet(STORAGE_KEY_AUTO);
			this.button = null;
			this.observer = null;
			this.pending = false;
		}

		/**
		 * Persists the manually marked plugin slugs.
		 */
		saveManual() {
			saveSet(STORAGE_KEY_MANUAL, this.manual);
		}

		/**
		 * Initialises styles and the mutation observer.
		 */
		init() {
			if (!this.list) {
				return;
			}
			this.injectStyle();
			this.observer = new MutationObserver(() => this.scheduleApply());
			this.observe();
			this.apply();
		}

		/**
		 * (Re)attaches the mutation observer to the plugin list.
		 */
		observe() {
			this.observer.observe(this.list, { childList: true, subtree: true });
		}

		/**
		 * Coalesces bursts of mutations into a single apply() call and
		 * prevents apply()'s own DOM writes from re-triggering itself.
		 */
		scheduleApply() {
			if (this.pending) {
				return;
			}
			this.pending = true;
			queueMicrotask(() => {
				this.pending = false;
				this.observer.disconnect();
				this.apply();
				this.observe();
			});
		}

		/**
		 * Adds the CSS rule used to hide rows.
		 */
		injectStyle() {
			const style = document.createElement('style');
			style.textContent = `body.${HIDDEN_CLASS}-active tr.${HIDDEN_CLASS}{display:none}`;
			document.head.appendChild(style);
		}

		/**
		 * Creates the toggle button after the top Apply button.
		 */
		buildButton() {
			const apply = document.getElementById('doaction');
			if (!apply) {
				return;
			}
			this.button = document.createElement('button');
			this.button.type = 'button';
			this.button.className = 'button button-compact';
			this.button.style.marginLeft = '4px';
			this.button.addEventListener('click', () => {
				this.hidden = !this.hidden;
				localStorage.setItem(STORAGE_KEY_ACTIVE, this.hidden ? '1' : '0');
				this.scheduleApply();
			});
			apply.insertAdjacentElement('afterend', this.button);
		}

		/**
		 * Checks whether a plugin's update row shows a notice without a usable update link.
		 *
		 * @param {HTMLTableRowElement|null} updateRow Associated update notice row.
		 * @return {boolean} True when the plugin is not one-click updatable.
		 */
		isAutoNonUpdatable(updateRow) {
			if (!updateRow) {
				return false;
			}
			if (updateRow.querySelector('.update-link, .updating-message, .updated-message')) {
				return false;
			}
			return Boolean(updateRow.querySelector('.update-message'));
		}

		/**
		 * Ensures the mark/unmark link exists in a row's action list and reflects its state.
		 *
		 * @param {HTMLTableRowElement} row Main plugin row.
		 * @param {string} slug Plugin slug (data-plugin value).
		 */
		syncMarkLink(row, slug) {
			const rowActions = row.querySelector('.row-actions');
			if (!rowActions) {
				return;
			}
			let span = rowActions.querySelector(`.${MARK_CLASS}`);
			if (!span) {
				rowActions.insertAdjacentHTML('beforeend', ` | <span class="${MARK_CLASS}"><a href="#"></a></span>`);
				span = rowActions.querySelector(`.${MARK_CLASS}`);
				span.querySelector('a').addEventListener('click', (e) => {
					e.preventDefault();
					if (this.manual.has(slug)) {
						this.manual.delete(slug);
					} else {
						this.manual.add(slug);
					}
					this.saveManual();
					this.scheduleApply();
				});
			}
			const marked = this.manual.has(slug);
			span.querySelector('a').textContent = marked ? 'Unmark as non-updatable' : 'Mark as non-updatable';
			span.classList.toggle('marked', marked);
		}

		/**
		 * Marks rows, syncs checkboxes and mark links, and shows or removes the toggle button.
		 */
		apply() {
			let count = 0;
			const rows = this.list.querySelectorAll('tr[data-plugin]:not(.plugin-update-tr)');
			rows.forEach((row) => {
				const slug = row.dataset.plugin;
				const updateRow = this.list.querySelector(`tr.plugin-update-tr[data-plugin="${CSS.escape(slug)}"]`);
				const auto = this.isAutoNonUpdatable(updateRow);
				const match = auto || this.manual.has(slug);

				// Cache detection for update-core.php, which has no signal of its own.
				// Only rows in the current view are touched, so pagination and filters are safe.
				if (auto) {
					this.auto.add(slug);
				} else {
					this.auto.delete(slug);
				}

				row.classList.toggle(HIDDEN_CLASS, match);
				updateRow?.classList.toggle(HIDDEN_CLASS, match);
				if (match) {
					count++;
				}

				const checkbox = row.querySelector('input[type="checkbox"]');
				if (checkbox) {
					checkbox.disabled = match && this.hidden;
					if (checkbox.disabled) {
						checkbox.checked = false;
					}
				}

				this.syncMarkLink(row, slug);
			});
			saveSet(STORAGE_KEY_AUTO, this.auto);

			if (count === 0) {
				this.hidden = false;
				localStorage.setItem(STORAGE_KEY_ACTIVE, '0');
				this.button?.remove();
				this.button = null;
			} else if (!this.button) {
				this.buildButton();
			}

			document.body.classList.toggle(`${HIDDEN_CLASS}-active`, this.hidden);
			if (this.button) {
				this.button.textContent = `${this.hidden ? 'Show' : 'Hide'} non-updatable (${count})`;
			}
		}
	}

	/**
	 * Hides non-updatable plugins on Dashboard > Updates and always disables
	 * their checkboxes. The page has no "no package" signal, so it relies on
	 * manual marks and on detection cached from the Plugins screen.
	 */
	class CoreUpdatesToggle {
		constructor() {
			this.table = document.getElementById('update-plugins-table');
			this.hidden = localStorage.getItem(STORAGE_KEY_ACTIVE_CORE) === '1';
			this.manual = loadSet(STORAGE_KEY_MANUAL);
			this.auto = loadSet(STORAGE_KEY_AUTO);
			this.button = null;
		}

		/**
		 * Adds styles, the toggle button and per-plugin mark links.
		 */
		init() {
			if (!this.table) {
				return;
			}
			const style = document.createElement('style');
			style.textContent = `body.${HIDDEN_CLASS}-active #update-plugins-table tr.${HIDDEN_CLASS}{display:none}`;
			document.head.appendChild(style);

			const submit = document.getElementById('upgrade-plugins');
			if (submit) {
				this.button = document.createElement('button');
				this.button.type = 'button';
				this.button.className = 'button';
				this.button.style.marginLeft = '4px';
				this.button.addEventListener('click', () => {
					this.hidden = !this.hidden;
					localStorage.setItem(STORAGE_KEY_ACTIVE_CORE, this.hidden ? '1' : '0');
					this.apply();
				});
				submit.insertAdjacentElement('afterend', this.button);
			}
			this.apply();
		}

		/**
		 * Returns the plugin checkboxes in the table body.
		 *
		 * @return {NodeListOf<HTMLInputElement>} Checkboxes.
		 */
		checkboxes() {
			return this.table.querySelectorAll('tbody input[type="checkbox"][name="checked[]"]');
		}

		/**
		 * Toggles a plugin's mark. Unmarking also drops a cached auto-detection,
		 * which the Plugins screen re-adds if it still applies.
		 *
		 * @param {string} slug Plugin slug.
		 */
		toggleMark(slug) {
			if (this.manual.has(slug) || this.auto.has(slug)) {
				this.manual.delete(slug);
				this.auto.delete(slug);
				saveSet(STORAGE_KEY_AUTO, this.auto);
			} else {
				this.manual.add(slug);
			}
			saveSet(STORAGE_KEY_MANUAL, this.manual);
			this.apply();
		}

		/**
		 * Ensures the mark/unmark link exists in a row's title cell and reflects its state.
		 *
		 * @param {HTMLTableRowElement} row Plugin row.
		 * @param {string} slug Plugin slug.
		 * @param {boolean} marked Whether the plugin is non-updatable.
		 */
		syncMarkLink(row, slug, marked) {
			const cell = row.querySelector('.plugin-title p') || row.querySelector('.plugin-title');
			if (!cell) {
				return;
			}
			let link = cell.querySelector(`.${MARK_CLASS}`);
			if (!link) {
				cell.insertAdjacentHTML('beforeend', `<br><a href="#" class="${MARK_CLASS}"></a>`);
				link = cell.querySelector(`.${MARK_CLASS}`);
				link.addEventListener('click', (e) => {
					e.preventDefault();
					this.toggleMark(slug);
				});
			}
			link.textContent = marked ? 'Unmark as non-updatable' : 'Mark as non-updatable';
		}

		/**
		 * Syncs rows, checkboxes, mark links and the toggle button.
		 */
		apply() {
			let count = 0;
			this.checkboxes().forEach((checkbox) => {
				const slug = checkbox.value;
				const row = checkbox.closest('tr');
				const match = this.manual.has(slug) || this.auto.has(slug);
				if (match) {
					count++;
					checkbox.checked = false;
				}
				checkbox.disabled = match;
				checkbox.title = match ? 'Marked as non-updatable' : '';
				if (row) {
					row.classList.toggle(HIDDEN_CLASS, match);
					this.syncMarkLink(row, slug, match);
				}
			});

			document.body.classList.toggle(`${HIDDEN_CLASS}-active`, this.hidden);
			if (this.button) {
				this.button.hidden = count === 0;
				this.button.textContent = `${this.hidden ? 'Show' : 'Hide'} non-updatable (${count})`;
			}
		}
	}

	if (/\/update-core\.php/.test(location.pathname)) {
		new CoreUpdatesToggle().init();
	} else {
		new NonUpdatableToggle().init();
	}
})();
