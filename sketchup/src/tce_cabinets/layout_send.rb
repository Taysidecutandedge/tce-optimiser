# TCE Cabinets — send the drawings to LayOut: one A3 landscape page per scene (Plan, Elevation X,
# Side X), each with the model viewport and a TCE title block. Needs SketchUp Pro / Studio (LayOut API).
module TCE
  module Cabinets
    A3 = [420.0, 297.0].freeze # mm, landscape
    SCALES = [10, 20, 25, 50, 100].freeze

    class << self
      def inch(v_mm) = v_mm / 25.4

      def b2(x, y, w, h)
        Geom::Bounds2d.new(inch(x), inch(y), inch(w), inch(h))
      end

      # Scene names the plugin makes, in sheet order.
      def drawing_scenes(model)
        names = model.pages.to_a.map(&:name)
        names.select { |n| n == 'Plan' || n.start_with?('Elevation ', 'Side ') }
      end

      # Smallest standard scale where a run of w x h mm fits in a viewport of vw x vh mm.
      def fit_scale(w_mm, h_mm, vw, vh)
        SCALES.find { |s| w_mm / s <= vw && h_mm / s <= vh }
      end

      # Size (mm) of what a scene shows, for picking its scale.
      def scene_extent(model, name)
        if name == 'Plan'
          bb = Geom::BoundingBox.new
          walls.each { |g| bb.add(g.bounds) }
          return [bb.width.to_mm, bb.height.to_mm] unless bb.empty?
        else
          l = name.sub(/\A(Elevation|Side) /, '')
          f = wall_faces.find { |ff| (wall_letter(ff[:g]) + (ff[:face] == :back ? ' (back)' : '')) == l }
          if f
            us = units_on(f)
            unless us.empty?
              return [(us.map { |u| u[:b] }.max - us.map { |u| u[:a] }.min).to_mm + 900, f[:h].to_mm + 600] if name.start_with?('Elevation')
              return [us.map { |u| u[:c]['D'].to_f }.max + 900, f[:h].to_mm + 600]
            end
          end
        end
        [4000.0, 3000.0]
      end

      def send_to_layout
        unless defined?(Layout::Document)
          UI.messagebox('Send to LayOut needs SketchUp Pro (LayOut). The Drawings scenes are still in the model: in LayOut, Insert the .skp and pick a scene for each viewport.')
          return
        end
        model = Sketchup.active_model
        make_drawings if drawing_scenes(model).empty?
        sc = drawing_scenes(model)
        return UI.messagebox('No drawing scenes yet. Draw the walls and units first.') if sc.empty?
        if model.path.to_s.empty?
          UI.messagebox('Save the SketchUp model first (File > Save), then Send to LayOut again. LayOut links to the saved file.')
          return
        end
        model.save
        job = File.basename(model.path, '.skp')
        out = File.join(File.dirname(model.path), "#{job} drawings.layout")
        doc = Layout::Document.new
        doc.page_info.width = inch(A3[0])
        doc.page_info.height = inch(A3[1])
        layer = doc.layers.first
        m = 10.0                       # margin
        tb = 80.0                      # title block width (right-hand strip)
        vw = A3[0] - 2 * m - tb - 5
        vh = A3[1] - 2 * m
        sc.each_with_index do |name, i|
          page = i.zero? ? doc.pages.first : doc.pages.add(name)
          page.name = name
          vp = Layout::SketchUpModel.new(model.path, b2(m, m, vw, vh))
          idx = vp.scenes.index(name)
          vp.current_scene = idx if idx
          vp.render_mode = Layout::SketchUpModel::HYBRID_RENDER rescue nil
          vp.perspective = false rescue nil
          w, h = scene_extent(model, name)
          s = fit_scale(w, h, vw, vh)
          scale_txt = 'NTS'
          if s
            begin
              vp.scale = 1.0 / s
              vp.preserve_scale_on_resize = true
              scale_txt = "1:#{s} @ A3"
            rescue StandardError
              scale_txt = 'NTS'
            end
          end
          doc.add_entity(vp, layer, page)
          title_block(doc, layer, page, A3[0] - m - tb, m, tb, vh, job, name, scale_txt, i + 1, sc.size)
        end
        doc.save(out)
        UI.openURL("file:///#{out.tr('\\', '/')}")
        out
      end

      def title_block(doc, layer, page, x, y, w, h, job, sheet, scale_txt, n, of)
        doc.add_entity(Layout::Rectangle.new(b2(x, y, w, h)), layer, page)
        rows = [
          ['Tayside Cut & Edge', 14],
          ['Cabinetry drawings', 9],
          ['', 9],
          ["Job: #{job}", 10],
          ["Sheet: #{sheet}", 10],
          ["Scale: #{scale_txt}", 9],
          ["Date: #{Time.now.strftime('%d/%m/%Y')}", 9],
          ["Page #{n} of #{of}", 9],
          ['', 9],
          ['All sizes in mm.', 8],
          ['Check all sizes on site before', 8],
          ['manufacture.', 8],
          ['', 9],
          ['Approved by: ______________', 9],
          ['', 9],
          ['Date: ______________', 9]
        ]
        ty = y + 6
        rows.each do |txt, pt|
          unless txt.empty?
            t = Layout::FormattedText.new(txt, Geom::Point2d.new(inch(x + 4), inch(ty)), Layout::FormattedText::ANCHOR_TYPE_TOP_LEFT)
            begin
              st = t.style
              st.font_size = pt
              t.style = st
            rescue StandardError
              nil
            end
            doc.add_entity(t, layer, page)
          end
          ty += pt * 0.55 + 2
        end
      end
    end
  end
end
