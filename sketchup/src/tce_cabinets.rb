# TCE Cabinets for SketchUp — Tayside Cut & Edge
# Builds cabinets the TCE way (same parts maths as the website cabinet builder),
# with Egger boards as materials and a cutlist export for the TCE optimiser.
require 'sketchup.rb'
require 'extensions.rb'

module TCE
  module Cabinets
    VERSION = '0.11.0'

    unless file_loaded?(__FILE__)
      ex = SketchupExtension.new('TCE Cabinets', 'tce_cabinets/main')
      ex.description = 'Build cabinets the TCE way: Egger boards, PWS fronts, and a cutlist for the TCE optimiser.'
      ex.version = VERSION
      ex.creator = 'Tayside Cut & Edge'
      ex.copyright = '2026 Tayside Cut & Edge'
      Sketchup.register_extension(ex, true)
      file_loaded(__FILE__)
    end
  end
end
