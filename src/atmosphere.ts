// The light at a time of day, in a kind of weather: sky colour, sun and sky light, fog and how brightly windows glow.
// Hours run 0-24; the sun rises at 6 and sets at 18. Ported from Studio's atmosphere.js, with its tuning: these are
// the values Studio's Site page shows under three.js r147, and the Engine renders them the same way (see engine.ts).
import { Color, MathUtils, Vector3 } from 'three'
import type { Weather } from './formats.ts'

interface Key {
    hour: number
    sky: string
    skyLight: string
    groundLight: string
    ambient: number
    sunColour: string
    sunIntensity: number
    windows: number
}

// Clear-sky light through the day, eased between these hours.
const DAY: Key[] = [
    { hour: 0, sky: '#0b1426', skyLight: '#3a4a6e', groundLight: '#141821', ambient: 0.22, sunColour: '#9fb4dd', sunIntensity: 0.16, windows: 1 },
    { hour: 5, sky: '#1a2440', skyLight: '#4a5878', groundLight: '#1d2029', ambient: 0.26, sunColour: '#9fb4dd', sunIntensity: 0.14, windows: 1 },
    { hour: 6, sky: '#d99a7a', skyLight: '#c9a493', groundLight: '#4a4038', ambient: 0.45, sunColour: '#ffb37a', sunIntensity: 0.45, windows: 0.6 },
    { hour: 7.5, sky: '#bcd3e6', skyLight: '#dfe7ee', groundLight: '#6d665c', ambient: 0.68, sunColour: '#ffe2c2', sunIntensity: 0.75, windows: 0 },
    { hour: 12, sky: '#cfe0ee', skyLight: '#e8eef3', groundLight: '#6d665c', ambient: 0.75, sunColour: '#ffffff', sunIntensity: 0.85, windows: 0 },
    { hour: 16.5, sky: '#c8dbe9', skyLight: '#e8e9ea', groundLight: '#6d665c', ambient: 0.72, sunColour: '#fff1dc', sunIntensity: 0.8, windows: 0 },
    { hour: 18, sky: '#e39a6b', skyLight: '#d8a487', groundLight: '#4f4237', ambient: 0.5, sunColour: '#ff9a5c', sunIntensity: 0.55, windows: 0.5 },
    { hour: 19.25, sky: '#3a3f66', skyLight: '#5d6386', groundLight: '#25242b', ambient: 0.32, sunColour: '#b7a6c9', sunIntensity: 0.18, windows: 0.95 },
    { hour: 21, sky: '#0f1830', skyLight: '#3a4a6e', groundLight: '#151922', ambient: 0.24, sunColour: '#9fb4dd', sunIntensity: 0.16, windows: 1 },
    { hour: 24, sky: '#0b1426', skyLight: '#3a4a6e', groundLight: '#141821', ambient: 0.22, sunColour: '#9fb4dd', sunIntensity: 0.16, windows: 1 },
]

interface Effect {
    sun: number
    ambient: number
    grey: number
    cloud: string
    fog: { near: number; far: number } | null
    precipitation: 'rain' | 'snow' | null
    gloom: number
}

// What each kind of weather does to the clear-sky light. `grey` is how far the sky washes out to cloud; fog distances
// are multiples of the distance the scene is framed at.
const WEATHER: Record<Weather, Effect> = {
    clear: { sun: 1, ambient: 1, grey: 0, cloud: '#9aa3ab', fog: null, precipitation: null, gloom: 0 },
    overcast: { sun: 0.18, ambient: 1.12, grey: 0.65, cloud: '#9aa3ab', fog: null, precipitation: null, gloom: 0.1 },
    fog: { sun: 0.12, ambient: 1.1, grey: 0.8, cloud: '#a9aeb1', fog: { near: 0.35, far: 1.6 }, precipitation: null, gloom: 0.15 },
    rain: { sun: 0.08, ambient: 0.85, grey: 0.75, cloud: '#6f777e', fog: { near: 0.9, far: 3.2 }, precipitation: 'rain', gloom: 0.35 },
    snow: { sun: 0.15, ambient: 1.15, grey: 0.7, cloud: '#c3c9ce', fog: { near: 0.8, far: 3.0 }, precipitation: 'snow', gloom: 0.2 },
}

const SUN_HIGHEST_DEG = 62
const MOON_DEG = 38

export interface Atmosphere {
    sky: string
    skyLight: string
    groundLight: string
    ambient: number
    sunColour: string
    sunIntensity: number
    direction: Vector3
    daylight: number
    windows: number
    fog: { near: number; far: number } | null
    precipitation: 'rain' | 'snow' | null
}

export function atmosphere(hour: number, weather: Weather): Atmosphere {
    const clear = interpolate(hour)
    const effect = WEATHER[weather] ?? WEATHER.clear
    const cloud = new Color(effect.cloud)
    const washed = (colour: string) => '#' + new Color(colour).lerp(cloud, effect.grey).getHexString()
    // Night clouds stay dark: the wash-out only goes as bright as the sky behind it.
    const darkness = 1 - clear.windows * 0.85

    return {
        sky: '#' + new Color(washed(clear.sky)).multiplyScalar(MathUtils.lerp(1, darkness, effect.grey)).getHexString(),
        skyLight: washed(clear.skyLight),
        groundLight: clear.groundLight,
        ambient: clear.ambient * effect.ambient,
        sunColour: clear.sunColour,
        sunIntensity: clear.sunIntensity * effect.sun,
        direction: lightDirection(hour),
        daylight: daylight(hour),
        windows: MathUtils.clamp(clear.windows + effect.gloom, 0, 1),
        fog: effect.fog,
        precipitation: effect.precipitation,
    }
}

function interpolate(hour: number): Omit<Key, 'hour'> {
    const after = DAY.findIndex((key) => key.hour > hour)
    const next = DAY[after === -1 ? DAY.length - 1 : after]!
    const previous = DAY[Math.max(0, (after === -1 ? DAY.length : after) - 1)]!
    const span = next.hour - previous.hour
    const t = span > 0 ? smooth((hour - previous.hour) / span) : 0
    const mix = (a: string, b: string) => '#' + new Color(a).lerp(new Color(b), t).getHexString()

    return {
        sky: mix(previous.sky, next.sky),
        skyLight: mix(previous.skyLight, next.skyLight),
        groundLight: mix(previous.groundLight, next.groundLight),
        sunColour: mix(previous.sunColour, next.sunColour),
        ambient: MathUtils.lerp(previous.ambient, next.ambient, t),
        sunIntensity: MathUtils.lerp(previous.sunIntensity, next.sunIntensity, t),
        windows: MathUtils.lerp(previous.windows, next.windows, t),
    }
}

// The sun crosses from east (+x) to west in the southern sky; at night the moon stands in for it.
function lightDirection(hour: number): Vector3 {
    const daytime = hour >= 6 && hour <= 18
    const progress = daytime ? (hour - 6) / 12 : ((hour + 6) % 24) / 12
    const across = Math.PI * progress
    const height = daytime ? MathUtils.degToRad(Math.max(4, SUN_HIGHEST_DEG * Math.sin(across))) : MathUtils.degToRad(MOON_DEG)
    return new Vector3(Math.cos(across) * Math.cos(height), Math.sin(height), 0.55 * Math.cos(height)).normalize()
}

// How high the sun stands, whatever the weather: 0 from sunset to sunrise, 1 at midday.
function daylight(hour: number): number {
    return hour > 6 && hour < 18 ? Math.sin((Math.PI * (hour - 6)) / 12) : 0
}

function smooth(t: number): number {
    return t * t * (3 - 2 * t)
}
