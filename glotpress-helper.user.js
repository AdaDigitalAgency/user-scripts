// ==UserScript==
// @name         GlotPress Helper
// @name:tr      GlotPress Yardımcısı
// @namespace    ada-digital-agency
// @version      0.2.0
// @description  Productivity tools for translate.wordpress.org: copy plugin/theme slugs from locale project lists, copy the first 10 incomplete projects from locale stats pages, and discard all translation warnings on a project page in one click.
// @description:tr translate.wordpress.org için verimlilik araçları: yerel proje listelerinden eklenti/tema kısa adlarını kopyalar, yerel istatistik sayfalarından eksik ilk 10 projeyi kopyalar ve bir proje sayfasındaki tüm çeviri uyarılarını tek tıklamayla yok sayar.
// @author       Emre Erkan
// @license      MIT
// @match        https://translate.wordpress.org/locale/*
// @match        https://translate.wordpress.org/projects/*
// @grant        GM_setClipboard
// @run-at       document-idle
// @downloadURL https://update.greasyfork.org/scripts/610652/GlotPress%20Helper.user.js
// @updateURL https://update.greasyfork.org/scripts/610652/GlotPress%20Helper.meta.js
// ==/UserScript==

(() => {
	'use strict';

	/**
	 * Adds a copy button next to the site title on locale project list and single project pages.
	 */
	class ProjectSlugCopier {
		/**
		 * Matches /locale/{locale}/{slug}/{type}/ and /locale/{locale}/{slug}/{type}/{project}/.
		 *
		 * @type {RegExp}
		 */
		static PATTERN = /^\/locale\/[^/]+\/[^/]+\/(wp-plugins|wp-themes)(?:\/([^/]+))?\/?$/;

		/**
		 * @type {number}
		 */
		static RESET_DELAY = 1500;

		/**
		 * @type {string}
		 */
		static ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="8" y="2" width="8" height="4" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>';

		/**
		 * @type {Object<string, string>}
		 */
		static LABELS = {
			idle: 'Copy',
			done: 'Copied',
			empty: 'No projects found',
			error: 'Error',
		};

		constructor() {
			this.match = window.location.pathname.match( ProjectSlugCopier.PATTERN );
			this.timer = null;
			this.button = null;
			this.label = null;
		}

		/**
		 * Injects the button when the page and anchor element are suitable.
		 *
		 * @return {void}
		 */
		init() {
			const anchor = document.querySelector( '.site-title' );

			if ( ! this.match || ! anchor ) {
				return;
			}

			this.button = this.createButton();
			anchor.insertAdjacentElement( 'afterend', this.button );
		}

		/**
		 * Builds the button element using WordPress button classes.
		 *
		 * @return {HTMLButtonElement}
		 */
		createButton() {
			const button = document.createElement( 'button' );

			button.type = 'button';
			button.className = 'button button-secondary gp-slug-copier';
			button.style.cssText = 'display:inline-flex;align-items:center;gap:6px;margin-left:12px;vertical-align:middle;line-height:1;';
			button.innerHTML = ProjectSlugCopier.ICON;

			this.label = document.createElement( 'span' );
			this.label.textContent = this.constructor.LABELS.idle;
			button.appendChild( this.label );

			button.addEventListener( 'click', () => this.copy() );

			return button;
		}

		/**
		 * Collects slugs and writes them to the clipboard.
		 *
		 * @return {void}
		 */
		copy() {
			const slugs = this.collect();

			if ( ! slugs.length ) {
				this.flash( 'empty' );
				return;
			}

			try {
				GM_setClipboard( slugs.join( '\n' ), 'text' );
				this.button.title = `${ slugs.length } ${ 1 === slugs.length ? 'project' : 'projects' }`;
				this.flash( 'done' );
			} catch ( error ) {
				console.error( '[GlotPress Slug Copier]', error );
				this.flash( 'error' );
			}
		}

		/**
		 * Returns the current project slug or the unique slugs listed on the page.
		 *
		 * @return {string[]}
		 */
		collect() {
			const [ , type, project ] = this.match;

			if ( project ) {
				return [ `${ type }/${ project }` ];
			}

			const slugs = Array.from( document.querySelectorAll( '.contribute-button' ) )
				.map( ( link ) => this.parse( link.href ) )
				.filter( Boolean );

			return [ ...new Set( slugs ) ];
		}

		/**
		 * Extracts "type/project" from a locale project URL.
		 *
		 * @param {string} href
		 * @return {string|null}
		 */
		parse( href ) {
			if ( ! href ) {
				return null;
			}

			const match = new URL( href, window.location.origin ).pathname.match( ProjectSlugCopier.PATTERN );

			return match && match[ 2 ] ? `${ match[ 1 ] }/${ match[ 2 ] }` : null;
		}

		/**
		 * Shows a temporary state label, then restores the idle label.
		 *
		 * @param {string} state
		 * @return {void}
		 */
		flash( state ) {
			clearTimeout( this.timer );
			this.label.textContent = this.constructor.LABELS[ state ];

			this.timer = setTimeout( () => {
				this.label.textContent = this.constructor.LABELS.idle;
			}, this.constructor.RESET_DELAY );
		}
	}

	/**
	 * Copies the first incomplete projects, in current table order, from locale stats pages.
	 */
	class IncompleteProjectCopier extends ProjectSlugCopier {
		/**
		 * Matches /locale/{locale}/{slug}/stats/plugins/ and /locale/{locale}/{slug}/stats/themes/.
		 *
		 * @type {RegExp}
		 */
		static STATS_PATTERN = /^\/locale\/[^/]+\/[^/]+\/stats\/(plugins|themes)\/?$/;

		/**
		 * Matches /projects/{type}/{project}/ links in the project column.
		 *
		 * @type {RegExp}
		 */
		static PROJECT_PATTERN = /^\/projects\/(wp-plugins|wp-themes)\/([^/]+)/;

		/**
		 * @type {number}
		 */
		static LIMIT = 10;

		/**
		 * @type {string[]}
		 */
		static PENDING_COLUMNS = [ 'Untranslated', 'Fuzzy', 'Waiting' ];

		/**
		 * @type {Object<string, string>}
		 */
		static LABELS = {
			idle: `Copy first ${ IncompleteProjectCopier.LIMIT } incomplete projects`,
			done: 'Copied',
			empty: 'No incomplete projects',
			error: 'Error',
		};

		constructor() {
			super();
			this.match = window.location.pathname.match( IncompleteProjectCopier.STATS_PATTERN );
		}

		/**
		 * Returns up to LIMIT project slugs that still have untranslated, fuzzy or waiting strings.
		 *
		 * @return {string[]}
		 */
		collect() {
			const rows = Array.from( document.querySelectorAll( '#stats-table tbody tr' ) )
				.filter( ( row ) => row.querySelector( '[data-column-title="Untranslated"]' ) );
			const slugs = [];

			for ( const row of rows ) {
				if ( slugs.length >= IncompleteProjectCopier.LIMIT ) {
					break;
				}

				if ( ! this.isIncomplete( row ) ) {
					continue;
				}

				const slug = this.parse( row.querySelector( 'th a' )?.getAttribute( 'href' ) );

				if ( slug && ! slugs.includes( slug ) ) {
					slugs.push( slug );
				}
			}

			return slugs;
		}

		/**
		 * Checks whether a stats row has any pending strings.
		 *
		 * @param {HTMLTableRowElement} row
		 * @return {boolean}
		 */
		isIncomplete( row ) {
			return IncompleteProjectCopier.PENDING_COLUMNS.some( ( column ) => {
				const cell = row.querySelector( `[data-column-title="${ column }"]` );

				return Number( cell?.dataset.sortValue || 0 ) > 0;
			} );
		}

		/**
		 * Extracts "type/project" from a /projects/ URL.
		 *
		 * @param {string} href
		 * @return {string|null}
		 */
		parse( href ) {
			if ( ! href ) {
				return null;
			}

			const match = new URL( href, window.location.origin ).pathname.match( IncompleteProjectCopier.PROJECT_PATTERN );

			return match ? `${ match[ 1 ] }/${ match[ 2 ] }` : null;
		}
	}

	/**
	 * Adds a toolbar link that discards every translation warning on a warnings-filtered project page.
	 */
	class WarningDiscarder {
		/**
		 * @type {string}
		 */
		static LINK_SELECTOR = 'tr.editor .discard-warning';

		/**
		 * @type {number}
		 */
		static DELAY = 100;

		/**
		 * @type {number}
		 */
		static TIMEOUT = 10000;

		/**
		 * @type {Object<string, Function>}
		 */
		static LABELS = {
			idle: ( total ) => `Discard all warnings (${ total })`,
			empty: () => 'No warnings to discard',
			running: ( processed, total ) => `Stop (${ processed }/${ total })`,
			finished: ( done, failed ) => ( failed ? `Done: ${ done }, failed: ${ failed }` : `Done: ${ done }` ),
			stopped: ( done, failed ) => `Stopped: ${ done }, failed: ${ failed }`,
		};

		constructor() {
			this.link = null;
			this.running = false;
			this.stopRequested = false;
			this.total = 0;
			this.done = 0;
			this.failed = 0;
			this.failedIds = new Set();
		}

		/**
		 * Injects the toolbar link on project translation pages with the warnings filter active.
		 *
		 * @return {void}
		 */
		init() {
			const params = new URLSearchParams( window.location.search );
			const toolbar = document.querySelector( '#upper-filters-toolbar > div, .upper-filters-toolbar > div' );

			if ( ! window.location.pathname.startsWith( '/projects/' ) || 'yes' !== params.get( 'filters[warnings]' ) || ! toolbar ) {
				return;
			}

			const separator = toolbar.querySelector( '.separator' );

			if ( separator ) {
				toolbar.appendChild( document.createTextNode( ' ' ) );
				toolbar.appendChild( separator.cloneNode( true ) );
				toolbar.appendChild( document.createTextNode( ' ' ) );
			}

			this.link = this.createLink();
			toolbar.appendChild( this.link );
			this.render( 'idle' );
		}

		/**
		 * Builds the toolbar link.
		 *
		 * @return {HTMLAnchorElement}
		 */
		createLink() {
			const link = document.createElement( 'a' );

			link.href = '#';
			link.className = 'gp-warning-discarder';
			link.addEventListener( 'click', ( event ) => {
				event.preventDefault();
				this.toggle();
			} );

			return link;
		}

		/**
		 * Starts the run, or requests a stop when already running.
		 *
		 * @return {void}
		 */
		toggle() {
			if ( this.running ) {
				this.stopRequested = true;
				return;
			}

			if ( ! this.pending().length ) {
				this.render( 'empty' );
				return;
			}

			this.run();
		}

		/**
		 * Opens each editor and discards its warnings sequentially, waiting for each request to finish.
		 *
		 * @return {Promise<void>}
		 */
		async run() {
			this.running = true;
			this.stopRequested = false;
			this.total = this.pending().length;
			this.done = 0;
			this.failed = 0;
			this.render( 'running' );

			while ( ! this.stopRequested ) {
				const anchor = this.pending()[ 0 ];

				if ( ! anchor ) {
					break;
				}

				const result = await this.discard( anchor );

				if ( true === result ) {
					this.done++;
				} else if ( false === result ) {
					this.failed++;
					this.failedIds.add( anchor.closest( 'tr.editor' ).id );
				}

				this.render( 'running' );
			}

			this.running = false;
			this.render( this.stopRequested ? 'stopped' : 'finished' );
		}

		/**
		 * Opens the row editor, clicks Discard and waits until the warning disappears.
		 *
		 * @param {HTMLAnchorElement} anchor
		 * @return {Promise<boolean|null>} True on success, false on failure, null when stopped.
		 */
		async discard( anchor ) {
			const editor = anchor.closest( 'tr.editor' );
			const id = editor.id;
			const before = this.count();

			editor.previousElementSibling?.querySelector( '.action.edit' )?.click();
			await this.sleep( WarningDiscarder.DELAY );

			( document.getElementById( id )?.querySelector( '.discard-warning' ) || anchor ).click();
			await this.sleep( WarningDiscarder.DELAY );

			const ok = await this.waitFor( () => this.count() < before );

			if ( ok ) {
				return true;
			}

			if ( this.stopRequested ) {
				return null;
			}

			console.warn( '[GlotPress Warning Discarder] Failed:', id );

			return false;
		}

		/**
		 * Polls a condition until it passes, the timeout is reached or a stop is requested.
		 *
		 * @param {Function} condition
		 * @return {Promise<boolean>}
		 */
		async waitFor( condition ) {
			const end = Date.now() + WarningDiscarder.TIMEOUT;

			while ( Date.now() < end ) {
				if ( condition() ) {
					return true;
				}

				if ( this.stopRequested ) {
					return false;
				}

				await this.sleep( WarningDiscarder.DELAY );
			}

			return false;
		}

		/**
		 * Returns the number of discard links on the page, including failed rows.
		 *
		 * @return {number}
		 */
		count() {
			return document.querySelectorAll( WarningDiscarder.LINK_SELECTOR ).length;
		}

		/**
		 * Returns discard links whose editor has not failed during this page session.
		 *
		 * @return {HTMLAnchorElement[]}
		 */
		pending() {
			return Array.from( document.querySelectorAll( WarningDiscarder.LINK_SELECTOR ) )
				.filter( ( link ) => ! this.failedIds.has( link.closest( 'tr.editor' )?.id ) );
		}

		/**
		 * @param {number} ms
		 * @return {Promise<void>}
		 */
		sleep( ms ) {
			return new Promise( ( resolve ) => setTimeout( resolve, ms ) );
		}

		/**
		 * Updates the link label for the given state.
		 *
		 * @param {string} state
		 * @return {void}
		 */
		render( state ) {
			const labels = WarningDiscarder.LABELS;
			const map = {
				idle: () => labels.idle( this.pending().length ),
				empty: () => labels.empty(),
				running: () => labels.running( this.done + this.failed, this.total ),
				finished: () => labels.finished( this.done, this.failed ),
				stopped: () => labels.stopped( this.done, this.failed ),
			};

			this.link.textContent = map[ state ]();
		}
	}

	new ProjectSlugCopier().init();
	new IncompleteProjectCopier().init();
	new WarningDiscarder().init();
})();