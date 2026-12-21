# TCE Cabinets — drawings for approval and building: one button makes the scenes
#   Plan            looking down, walls + units + plan dimensions
#   Elevation A..   face-on to each wall that has units, that wall and its units only, with widths
#                   along the top and bottom and the heights up the side
#   Side A..        end-on to each run, depths and heights
# All flat (parallel projection) so they can go straight into LayOut for approval drawings.
# Walls, floor and units sit on tags (one per wall) so the scenes can show just what they need;
# the Walls on/off button hides every wall and the floor.
module TCE
  module Cabinets
    class << self
      LETTERS = ('A'..'Z').to_a.freeze

      def wall_letter(g)
        l = g.get_attribute(WALL, 'letter')
        return l if l
        used = walls.map { |w| w.get_attribute(WALL, 'letter') }.compact
        l = (LETTERS - used).first || "W#{used.size + 1}"
        g.set_attribute(WALL, 'letter', l)
        l
      end

      def floors
        Sketchup.active_model.entities.grep(Sketchup::Group).select { |g| g.get_attribute(WALL, 'floor') }
      end

      # Every wall and floor onto its tag (old models had none).
      def tag_walls
        walls.each { |g| g.layer = tag("TCE wall #{wall_letter(g)}") }
        floors.each { |g| g.layer = tag('TCE floor') }
      end

      def tce_tags
        Sketchup.active_model.layers.to_a.select { |l| l.name.start_with?('TCE ') }
      end

      # Walls on/off: hides the selected walls; with no wall selected, hides or shows them all (and the floor).
      def toggle_walls
        tag_walls
        sel = Sketchup.active_model.selection.to_a.select { |e| wall?(e) }
        unless sel.empty?
          sel.each { |g| g.layer.visible = false if g.layer }
          Sketchup.active_model.selection.clear
          return :some
        end
        ls = tce_tags.select { |l| l.name.start_with?('TCE wall ') || l.name == 'TCE floor' }
        return if ls.empty?
        on = !ls.all?(&:visible?)
        ls.each { |l| l.visible = on }
        on
      end

      # Dimensions on/off: plan dimensions (elevation and side dimensions show in their own scenes).
      def toggle_dims
        ls = tce_tags.select { |l| l.name == 'TCE plan dimensions' || l.name.start_with?('TCE elevation ', 'TCE side ') || l.name == 'TCE heights' }
        return if ls.empty?
        on = !ls.any?(&:visible?)
        ls.each { |l| l.visible = on && !l.name.start_with?('TCE elevation ', 'TCE side ') }
        on
      end

      def pt(f, u, y, z)
        along(along(along(f[:s], f[:d], u), f[:n], y), Geom::Vector3d.new(0, 0, 1), z)
      end

      def v3(x, y, z, len)
        v = Geom::Vector3d.new(x, y, z)
        v.length = len
        v
      end

      # Heights of a set of units (mm): floor, legs, carcass tops, worktop, wall unit bottom/top, ceiling.
      def height_stops(us, ceiling_mm)
        zs = [0.0, ceiling_mm]
        us.each do |u|
          c = u[:c]
          if c['type'] == 'wall'
            zs += [c['wz'].to_f, c['wz'].to_f + c['H'].to_f]
          else
            leg = c['leg'].to_f
            zs += [leg, leg + c['H'].to_f]
            zs << leg + c['H'].to_f + project['worktopT'].to_f if c['type'] == 'base'
          end
        end
        zs.map { |v| v.round(1) }.uniq.sort
      end

      def top_mm(c)
        c['type'] == 'wall' ? c['wz'].to_f + c['H'].to_f : c['leg'].to_f + c['H'].to_f
      end

      # Face-on dimensions for one wall's units, in a vertical plane just in front of the doors.
      def elevation_dims(ents, f, us, layer)
        up = Geom::Vector3d.new(0, 0, 1)
        y = mm(us.map { |u| u[:c]['D'].to_f }.max + 40)
        a0 = us.map { |u| u[:a] }.min
        b0 = us.map { |u| u[:b] }.max
        upper = us.select { |u| u[:wall] || %w[tall wardrobe].include?(u[:c]['type']) }
        lower = us.reject { |u| u[:wall] }
        ztop = mm(us.map { |u| top_mm(u[:c]) }.max)
        row = lambda do |list, z, off|
          next if list.empty?
          stops = ([a0, b0] + list.flat_map { |u| [u[:a], u[:b]] }).uniq { |v| (v * 100).round }.sort
          stops.each_cons(2) { |p, q| dim(ents, pt(f, p, y, z), pt(f, q, y, z), off, layer) }
        end
        row.call(upper, ztop, v3(0, 0, 1, mm(200))) # wall units and talls along the top
        dim(ents, pt(f, a0, y, ztop), pt(f, b0, y, ztop), v3(0, 0, 1, mm(420)), layer) # overall
        row.call(lower, 0, v3(0, 0, -1, mm(200)))
        side = f[:d].reverse
        side.length = mm(250)
        zs = height_stops(us, f[:h].to_mm)
        zs.each_cons(2) { |p, q| dim(ents, pt(f, a0, y, mm(p)), pt(f, a0, y, mm(q)), side, layer) }
        label_units(ents, f, us, layer)
      end

      # Unit numbers and names on the face of each unit, numbered left to right (talls and bases first,
      # then wall units), so the elevation reads like a kitchen sheet.
      def label_units(ents, f, us, layer)
        y = mm(us.map { |u| u[:c]['D'].to_f }.max + 30)
        order = us.sort_by { |u| [u[:wall] ? 1 : 0, u[:a]] }
        order.each_with_index do |u, i|
          c = u[:c]
          name = u[:e].definition.get_attribute(DICT, 'label') || c['name']
          name = "#{c['W'].to_f.round} #{c['type']}" if name.to_s.strip.empty?
          zmid = top_mm(c) - c['H'].to_f / 2
          t = ents.add_text("#{i + 1}  #{name}", pt(f, (u[:a] + u[:b]) / 2, y, mm(zmid)))
          next unless t
          t.leader_type = 0 if t.respond_to?(:leader_type=)
          t.layer = layer if t.respond_to?(:layer=)
          t.set_attribute(DICT, 'unit_no', i + 1) if t.respond_to?(:set_attribute)
        end
      end

      # End-on dimensions at the left end of a run: depths and heights.
      def side_dims(ents, f, us, layer)
        a0 = us.map { |u| u[:a] }.min
        fth = 18.0
        base = us.reject { |u| u[:wall] }
        wallu = us.select { |u| u[:wall] }
        down = v3(0, 0, -1, mm(150))
        unless base.empty?
          d = base.map { |u| u[:c]['D'].to_f }.max
          [[0, d], [d, d + fth]].each { |p, q| dim(ents, pt(f, a0, mm(p), 0), pt(f, a0, mm(q), 0), down, layer) }
          if base.any? { |u| u[:c]['type'] == 'base' }
            zt = mm(base.map { |u| top_mm(u[:c]) }.max + project['worktopT'].to_f)
            dim(ents, pt(f, a0, 0, zt), pt(f, a0, mm(d + fth + project['worktopOver'].to_f), zt), v3(0, 0, 1, mm(120)), layer)
          end
        end
        unless wallu.empty?
          d = wallu.map { |u| u[:c]['D'].to_f }.max
          zb = mm(wallu.map { |u| u[:c]['wz'].to_f }.min)
          [[0, d], [d, d + fth]].each { |p, q| dim(ents, pt(f, a0, mm(p), zb), pt(f, a0, mm(q), zb), down, layer) }
        end
        y = mm(us.map { |u| u[:c]['D'].to_f }.max + fth + 60)
        out = f[:n].clone
        out.length = mm(250)
        zs = height_stops(us, f[:h].to_mm)
        zs.each_cons(2) { |p, q| dim(ents, pt(f, a0, y, mm(p)), pt(f, a0, y, mm(q)), out, layer) }
      end

      def flat_camera(eye, target, up)
        cam = Sketchup::Camera.new(eye, target, up)
        cam.perspective = false
        cam
      end

      # Show only these tags (other TCE tags hidden; the user's own tags are left alone).
      def show_only(names)
        tce_tags.each { |l| l.visible = names.include?(l.name) }
      end

      def scene(name, cam, zoom_to)
        model = Sketchup.active_model
        view = model.active_view
        view.camera = cam
        view.zoom(zoom_to.compact) unless zoom_to.compact.empty?
        page = model.pages[name] || model.pages.add(name)
        page.update
        page
      end

      def make_drawings
        model = Sketchup.active_model
        faces = wall_faces
        if faces.empty?
          UI.messagebox('Draw the walls first (Draw walls button) and put some units against them, then Drawings makes the plan, an elevation for each wall and side views as scenes.')
          return
        end
        model.start_operation('TCE: drawings', true)
        tag_walls
        grp = fresh_dims_group
        plan_dims(grp.entities, faces)
        runs = []
        on_wall = {}
        faces.each do |f|
          us = units_on(f)
          next if us.empty?
          l = wall_letter(f[:g]) + (f[:face] == :back ? ' (back)' : '')
          us.each { |u| u[:e].layer = tag("TCE units #{l}"); on_wall[u[:e]] = true }
          eg = grp.entities.add_group
          eg.name = "Elevation #{l}"
          elevation_dims(eg.entities, f, us, tag("TCE elevation #{l}"))
          eg.layer = tag("TCE elevation #{l}")
          sg = grp.entities.add_group
          sg.name = "Side #{l}"
          side_dims(sg.entities, f, us, tag("TCE side #{l}"))
          sg.layer = tag("TCE side #{l}")
          runs << [l, f, us, eg, sg]
        end
        model.active_entities.grep(Sketchup::ComponentInstance).each do |e|
          e.layer = tag('TCE units') if cabinet?(e) && !on_wall[e]
        end
        grp.locked = true

        names = tce_tags.map(&:name)
        z = Geom::Vector3d.new(0, 0, 1)
        # plan, looking down
        show_only(names.select { |n| n.start_with?('TCE wall ', 'TCE units') || ['TCE floor', 'TCE plan dimensions'].include?(n) })
        bb = Geom::BoundingBox.new
        walls.each { |g| bb.add(g.bounds) }
        c = bb.center
        scene('Plan', flat_camera(Geom::Point3d.new(c.x, c.y, c.z + mm(20_000)), Geom::Point3d.new(c.x, c.y, 0), Geom::Vector3d.new(0, 1, 0)),
              walls + [grp])
        runs.each do |l, f, us, eg, sg|
          wl = "TCE wall #{wall_letter(f[:g])}"
          mid = (us.map { |u| u[:a] }.min + us.map { |u| u[:b] }.max) / 2
          show_only([wl, "TCE units #{l}", "TCE elevation #{l}"])
          eye = pt(f, mid, mm(6000), mm(1200))
          scene("Elevation #{l}", flat_camera(eye, pt(f, mid, 0, mm(1200)), z), [f[:g], eg] + us.map { |u| u[:e] })
          show_only(["TCE units #{l}", "TCE side #{l}"])
          a0 = us.map { |u| u[:a] }.min
          eye = pt(f, a0 - mm(6000), mm(400), mm(1200))
          scene("Side #{l}", flat_camera(eye, pt(f, a0, mm(400), mm(1200)), z), [sg] + us.map { |u| u[:e] })
        end
        # leave the model on the plan with everything (but the elevation/side dims) showing
        show_only(names.reject { |n| n.start_with?('TCE elevation ', 'TCE side ') })
        model.pages.selected_page = model.pages['Plan'] if model.pages['Plan']
        model.commit_operation
        runs.size
      rescue StandardError
        model.abort_operation if model
        raise
      end
    end
  end
end
