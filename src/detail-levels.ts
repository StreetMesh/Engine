// Which of a model's levels of detail to show: the coarsest whose outline strays from the original by less than a
// couple of the screen's pixels, so the switch can't be seen. Each level carries that stray, its geometric error in
// meters, in the lockfile. Ported from Studio's detail-levels.js, with its tuning.
import type { PerspectiveCamera, WebGLRenderer } from 'three'

// A level shows once its error spans fewer pixels than this.
export const SWITCH_PIXELS = 2
// A Quest 3 shows about 25 pixels per degree. A headset tells the page no pixel size of its own, so this stands for it.
const HEADSET_PIXELS_PER_DEGREE = 25
// Keeps a model from flickering between levels at the edge of a switch: a coarser level must be this much within its
// limit to take over, and a level shown stays until it's this much past it.
const MARGIN = 0.15
const DEGREE = Math.PI / 180

// The angle one pixel spans, in radians: what a pixel covers at a distance of one meter, in meters.
export function pixelAngle(camera: PerspectiveCamera, renderer: WebGLRenderer): number {
    if (renderer.xr.isPresenting) return DEGREE / HEADSET_PIXELS_PER_DEGREE
    return (camera.fov * DEGREE) / Math.max(1, renderer.domElement.height)
}

// errors: each level's geometric error in meters, finest (level 0, error 0) first. current: the level shown now.
// metersPerPixel: what one pixel covers at the model's distance.
export function chooseLevel(errors: number[], current: number, metersPerPixel: number): number {
    let chosen = 0
    errors.forEach((error, level) => {
        const limit = SWITCH_PIXELS * metersPerPixel * (level > current ? 1 - MARGIN : 1 + MARGIN)
        if (error <= limit) chosen = level
    })
    return chosen
}
