// Colours as written, as Studio's viewers drew them on three.js r147: no colour management, so a colour made from a hex
// number keeps those numbers. Imported first by anything that makes a colour as it loads, since one made before this
// runs is converted and comes out darker.
import { ColorManagement } from 'three'

ColorManagement.enabled = false
