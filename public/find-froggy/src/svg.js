/**
 * Hand-rolled SVG markup for the recolourable characters: the frogs (targets
 * and decoys), the penguin distractor, and Mommy frog's nest in the header
 * (which holds the three `winfrog-*` babies that pop in as you find them).
 */

import { shade } from './color.js';

/**
 * A frog rendered in the given body colour. Used both for the on-screen
 * critters and the flying-home animation.
 *
 * @param {string} hex
 * @returns {string}
 */
export function frogSVG(hex) {
	const dark = shade(hex, -0.32),
		light = shade(hex, 0.34);
	return `<svg viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(0 6)">
      <ellipse cx="22" cy="84" rx="14" ry="9" fill="${dark}"/><ellipse cx="78" cy="84" rx="14" ry="9" fill="${dark}"/>
      <ellipse cx="50" cy="60" rx="33" ry="30" fill="${hex}"/><ellipse cx="50" cy="70" rx="19" ry="16" fill="${light}"/>
      <circle cx="31" cy="30" r="15" fill="${hex}"/><circle cx="69" cy="30" r="15" fill="${hex}"/>
      <circle cx="31" cy="29" r="10" fill="#fff"/><circle cx="69" cy="29" r="10" fill="#fff"/>
      <circle cx="32" cy="31" r="5.2" fill="#222"/><circle cx="70" cy="31" r="5.2" fill="#222"/>
      <circle cx="34" cy="28.5" r="1.8" fill="#fff"/><circle cx="72" cy="28.5" r="1.8" fill="#fff"/>
      <path d="M33 63 Q50 80 67 63" stroke="${dark}" stroke-width="4.2" fill="none" stroke-linecap="round"/>
      <ellipse cx="33" cy="83" rx="8" ry="6" fill="${hex}"/><ellipse cx="67" cy="83" rx="8" ry="6" fill="${hex}"/></g></svg>`;
}

/**
 * The penguin distractor — a fixed-colour creature that's never a target.
 *
 * @returns {string}
 */
export function penguinSVG() {
	const dk = '#3a4666',
		dk2 = '#2c3550',
		be = '#ff9f33';
	return `<svg viewBox="0 0 100 100" aria-hidden="true"><g transform="translate(0 3)">
      <ellipse cx="27" cy="60" rx="10" ry="20" fill="${dk2}" transform="rotate(20 27 60)"/>
      <ellipse cx="73" cy="60" rx="10" ry="20" fill="${dk2}" transform="rotate(-20 73 60)"/>
      <ellipse cx="50" cy="56" rx="29" ry="36" fill="${dk}"/>
      <ellipse cx="50" cy="63" rx="19" ry="27" fill="#fdfdff"/>
      <ellipse cx="41" cy="92" rx="8.5" ry="4.5" fill="${be}"/>
      <ellipse cx="59" cy="92" rx="8.5" ry="4.5" fill="${be}"/>
      <circle cx="40" cy="35" r="6" fill="#fff"/><circle cx="60" cy="35" r="6" fill="#fff"/>
      <circle cx="41" cy="36" r="3" fill="#222"/><circle cx="59" cy="36" r="3" fill="#222"/>
      <circle cx="42.2" cy="34.8" r="1" fill="#fff"/><circle cx="60.2" cy="34.8" r="1" fill="#fff"/>
      <path d="M44 43 L56 43 L50 51 Z" fill="${be}"/></g></svg>`;
}

/**
 * Mommy frog's nest, tinted to the target colour. Contains three hidden
 * `winfrog-{0,1,2}` baby groups that animate in as the matching frogs fly home.
 *
 * @param {string} hex
 * @returns {string}
 */
export function houseSVG(hex) {
	const leaf = hex,
		leafD = shade(hex, -0.18),
		twig = '#a9763f',
		twigD = '#754d24',
		straw = '#e7c878',
		strawD = '#caa44e',
		dk = '#2c2014';
	/**
	 * @param {number} cx
	 * @param {number} cy
	 * @param {number} r
	 */
	const win = (cx, cy, r) =>
		`<circle cx="${cx}" cy="${cy}" r="${r + 2}" fill="${twigD}"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="${dk}"/>`;
	/**
	 * @param {string} id
	 * @param {number} cx
	 * @param {number} cy
	 * @param {number} r
	 */
	const baby = (
		id,
		cx,
		cy,
		r,
	) => `<g transform="translate(${cx} ${cy})"><g id="${id}" class="winfrog">
       <circle cx="0" cy="1.5" r="${(r * 0.95).toFixed(1)}" fill="${hex}"/>
       <circle cx="${(-r * 0.5).toFixed(1)}" cy="${(-r * 0.45).toFixed(1)}" r="${(r * 0.4).toFixed(1)}" fill="${hex}"/>
       <circle cx="${(r * 0.5).toFixed(1)}" cy="${(-r * 0.45).toFixed(1)}" r="${(r * 0.4).toFixed(1)}" fill="${hex}"/>
       <circle cx="${(-r * 0.5).toFixed(1)}" cy="${(-r * 0.45).toFixed(1)}" r="${(r * 0.24).toFixed(1)}" fill="#fff"/>
       <circle cx="${(r * 0.5).toFixed(1)}" cy="${(-r * 0.45).toFixed(1)}" r="${(r * 0.24).toFixed(1)}" fill="#fff"/>
       <circle cx="${(-r * 0.45).toFixed(1)}" cy="${(-r * 0.4).toFixed(1)}" r="${(r * 0.12).toFixed(1)}" fill="#222"/>
       <circle cx="${(r * 0.55).toFixed(1)}" cy="${(-r * 0.4).toFixed(1)}" r="${(r * 0.12).toFixed(1)}" fill="#222"/>
       <path d="M${(-r * 0.4).toFixed(1)} ${(r * 0.35).toFixed(1)} Q0 ${(r * 0.75).toFixed(1)} ${(r * 0.4).toFixed(1)} ${(r * 0.35).toFixed(1)}" stroke="${shade(hex, -0.3)}" stroke-width="${(r * 0.16).toFixed(1)}" fill="none" stroke-linecap="round"/>
     </g></g>`;
	return `<svg viewBox="0 0 100 100" width="60" height="56" aria-hidden="true"><g transform="translate(0 -3)">
      <ellipse cx="50" cy="91" rx="42" ry="7" fill="${strawD}" opacity=".55"/>
      <path d="M12 90 Q10 42 50 36 Q90 42 88 90 Z" fill="${twig}"/>
      <path d="M16 82 Q50 74 84 82" stroke="${twigD}" stroke-width="2" fill="none"/>
      <path d="M16 73 Q50 66 84 73" stroke="${twigD}" stroke-width="2" fill="none"/>
      <path d="M34 44 L34 88 M50 40 L50 90 M66 44 L66 88" stroke="${twigD}" stroke-width="1.4" opacity=".4"/>
      <path d="M6 50 Q50 8 94 50 Q50 31 6 50 Z" fill="${straw}"/>
      <path d="M13 48 L5 60 M30 39 L24 55 M50 34 L50 52 M70 39 L76 55 M87 48 L95 60" stroke="${strawD}" stroke-width="2" fill="none" stroke-linecap="round"/>
      <g fill="${leaf}" stroke="${leafD}" stroke-width="1"><ellipse cx="20" cy="42" rx="8" ry="4.5" transform="rotate(-32 20 42)"/><ellipse cx="80" cy="42" rx="8" ry="4.5" transform="rotate(32 80 42)"/></g>
      ${win(30, 64, 8)}${win(70, 64, 8)}${win(50, 52, 8)}
      <path d="M40 90 L40 70 Q50 62 60 70 L60 90 Z" fill="${dk}"/>
      <g transform="translate(50 80) scale(.30) translate(-50 -50)">
        <ellipse cx="50" cy="60" rx="33" ry="30" fill="${hex}"/><circle cx="31" cy="30" r="15" fill="${hex}"/><circle cx="69" cy="30" r="15" fill="${hex}"/>
        <circle cx="31" cy="29" r="10" fill="#fff"/><circle cx="69" cy="29" r="10" fill="#fff"/>
        <circle cx="33" cy="31" r="5.2" fill="#222"/><circle cx="71" cy="31" r="5.2" fill="#222"/>
        <path d="M33 63 Q50 80 67 63" stroke="${shade(hex, -0.32)}" stroke-width="4.2" fill="none" stroke-linecap="round"/></g>
      ${baby('winfrog-0', 30, 64, 6)}${baby('winfrog-1', 70, 64, 6)}${baby('winfrog-2', 50, 52, 6)}
    </g></svg>`;
}
