- Finish 'glass' (look.glass = true -> app glassPlate renders the plate behind for refraction): glass_clear body
  (transmission 1, ior 1.62, dispersion 5, thin aqua attenuation, envMap x3 on transmissive parts), design = glass_engrave
  relief layer (core.js engraveMaps/reliefMat: level-stretched artwork -> bump (cut in) + alpha/emissive frost in the cut,
  material.userData.relief). Relief screens always get the window-streak reflection layer. isRelief() covers clay + glass.
