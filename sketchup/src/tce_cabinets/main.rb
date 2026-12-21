# TCE Cabinets — main code. The panel (ui/panel.html) does all the cabinet maths with the
# website engine and sends back a list of boxes; this file draws them, keeps the cabinet's
# settings on the component so it can be edited later, and writes the cutlist files.
require 'json'

module TCE
  module Cabinets
    unless defined?(DIR) # (Reload loads this file again)
      DIR = File.dirname(__FILE__)
      UI_DIR = File.join(DIR, 'ui')
      TEX_DIR = File.join(DIR, 'textures')
      DICT = 'tce'.freeze           # on cabinet definitions: 'cab' (JSON settings), 'name', 'version'
      PART_DICT = 'tce_part'.freeze # on each part group: name, board, sizes, edging, grain
      TEX_MM = 600.0                # one swatch image covers 600 x 600 mm of board
    end

    # ------------------------------------------------------------ selection
    class SelectionWatcher < Sketchup::SelectionObserver
      def onSelectionBulkChange(_sel)
        TCE::Cabinets.send_selection
      end

      def onSelectionCleared(_sel)
        TCE::Cabinets.send_selection
      end
    end

    class ModelWatcher < Sketchup::AppObserver
      def onNewModel(_m)
        TCE::Cabinets.attach_observer
      end

      def onOpenModel(_m)
        TCE::Cabinets.attach_observer
      end

      def onActivateModel(_m)
        TCE::Cabinets.attach_observer
      end
    end

    class << self
      attr_reader :dialog

      # ---------------------------------------------------------------- updating
      # Update without restarting SketchUp: pick the new .rbz, SketchUp installs it over the old one,
      # then the plugin's code and panel are loaded again.
      def update_from_file
        path = UI.openpanel('Pick the new TCE Cabinets .rbz', '', 'SketchUp extension|*.rbz||')
        return unless path
        Sketchup.install_from_archive(path, false)
        v = reload!
        UI.messagebox("TCE Cabinets updated to v#{v}.\n\nNew toolbar buttons (if any) show after the next SketchUp restart; everything else is live now.")
      end

      # Load the plugin's Ruby files again and reopen the panel fresh.
      def reload!
        if @dialog
          @dialog.close if @dialog.visible?
          @dialog = nil
        end
        @ready = false
        @pending = []
        vfile = File.join(File.dirname(DIR), 'tce_cabinets.rb')
        v = File.exist?(vfile) ? File.read(vfile, encoding: 'UTF-8')[/VERSION = '([^']+)'/, 1] : nil
        if v
          TCE::Cabinets.send(:remove_const, :VERSION) if TCE::Cabinets.const_defined?(:VERSION, false)
          TCE::Cabinets.const_set(:VERSION, v)
        end
        verbose = $VERBOSE
        $VERBOSE = nil # quiet 'method redefined' noise in the Ruby Console
        begin
          %w[walls place_tool dims drawings runs ease layout_send main].each { |f| load File.join(DIR, "#{f}.rb") }
        ensure
          $VERBOSE = verbose
        end
        show_panel
        TCE::Cabinets::VERSION
      end

      # ---------------------------------------------------------------- panel
      def show_panel
        if @dialog && @dialog.visible?
          @dialog.bring_to_front
          return
        end
        @dialog = UI::HtmlDialog.new(
          dialog_title: 'TCE Cabinets', preferences_key: 'TCE_Cabinets_Panel',
          style: UI::HtmlDialog::STYLE_DIALOG, width: 430, height: 820,
          min_width: 360, min_height: 400, scrollable: true, resizable: true
        )
        @ready = false
        # a version query stops SketchUp's browser keeping the last version's panel scripts
        @dialog.set_url('file:///' + File.join(UI_DIR, 'panel.html').sub(%r{\A/+}, '').gsub(' ', '%20') + "?v=#{VERSION}-#{Time.now.to_i}")
        @dialog.add_action_callback('ready') { |_c, _j| on_ready }
        @dialog.add_action_callback('place') { |_c, j| guard('Place') { place(JSON.parse(j)) } }
        @dialog.add_action_callback('update') do |_c, j|
          ok = false
          guard('Update') { update(JSON.parse(j)); ok = true }
          js("TCEUI.updated(#{ok})") # the panel shows Updated / Didn't update
        end
        @dialog.add_action_callback('export_request') { |_c, _j| guard('Export') { export_request } }
        @dialog.add_action_callback('save_export') { |_c, j| guard('Export') { save_export(JSON.parse(j)) } }
        @dialog.add_action_callback('save_project') do |_c, j|
          guard('Project settings') { save_project(JSON.parse(j)); js("TCEUI.project(#{JSON.generate(project)})") }
        end
        @dialog.add_action_callback('wall_trim') do |_c, j|
          guard('Wall trims') { d = JSON.parse(j); g = wall_by_pid(d['pid']); set_wall_trim(g, d['k'], d['on']) if g; send_selection }
        end
        @dialog.add_action_callback('flip_wall') do |_c, j|
          guard('Swap room side') { d = JSON.parse(j); g = wall_by_pid(d['pid']); flip_walls([g]) if g; send_selection }
        end
        @dialog.add_action_callback('add_opening') do |_c, j|
          guard('Add opening') { d = JSON.parse(j); g = wall_by_pid(d['pid']); add_opening(g, d['o']) if g; send_selection }
        end
        @dialog.add_action_callback('remove_opening') do |_c, j|
          guard('Remove opening') { d = JSON.parse(j); g = wall_by_pid(d['pid']); remove_opening(g, d['i'].to_i) if g; send_selection }
        end
        @dialog.add_action_callback('bulk_request') { |_c, j| guard('Change boards') { bulk_request(JSON.parse(j)) } }
        @dialog.add_action_callback('bulk_update') do |_c, j|
          n = 0
          guard('Change boards') { JSON.parse(j).each { |d| update(d); n += 1 } }
          js("TCEUI.bulkDone(#{n})")
          send_selection(true) # the unit form shows the new boards (Rob 21 Dec: the two board boxes were fighting)
        end
        @dialog.add_action_callback('place_many') { |_c, j| guard('Fill') { place_many(JSON.parse(j)) } }
        @dialog.add_action_callback('tool') { |_c, j| guard('Tool') { start_tool(j.to_s.delete('"')) } }
        @dialog.set_on_closed { detach_observer }
        @dialog.show
      end

      def guard(what)
        yield
      rescue StandardError => e
        puts "TCE Cabinets #{what} error: #{e.message}\n#{e.backtrace.first(6).join("\n")}"
        UI.messagebox("TCE Cabinets: #{what} went wrong.\n\n#{e.message}\n\n(Details are in Window > Ruby Console.)")
      end

      def js(code)
        @dialog.execute_script(code) if @dialog && @dialog.visible?
      end

      def on_ready
        @ready = true
        js("TCEUI.version(#{VERSION.to_json})")
        js("TCEUI.project(#{JSON.generate(project)})")
        attach_observer
        send_used_boards
        send_selection
        (@pending || []).each { |code| js(code) }
        @pending = []
      end

      # Boards already used in this model go to the top of the panel's board picker.
      def send_used_boards
        m = Sketchup.active_model
        return unless m
        n = Hash.new(0)
        m.definitions.each do |d|
          raw = d.get_attribute(DICT, 'cab')
          next unless raw
          c = JSON.parse(raw) rescue next
          [c['mat'], c['fmat']].compact.each { |l| n[l] += d.count_instances }
        end
        js("TCEUI.used(#{JSON.generate(n.sort_by { |_, v| -v }.map(&:first).first(8))})")
      end

      # Toolbar buttons talk to the panel; open it first if it isn't showing.
      def panel_js(code)
        if @dialog && @dialog.visible? && @ready
          js(code)
        else
          (@pending ||= []) << code
          show_panel
        end
      end

      def attach_observer
        detach_observer
        @sel_watcher ||= SelectionWatcher.new
        @sel_model = Sketchup.active_model
        @sel_model.selection.add_observer(@sel_watcher) if @sel_model
        unless @app_watcher
          @app_watcher = ModelWatcher.new
          Sketchup.add_observer(@app_watcher)
        end
        send_selection
      end

      def detach_observer
        @sel_model.selection.remove_observer(@sel_watcher) if @sel_model && @sel_watcher
      rescue StandardError
        nil
      ensure
        @sel_model = nil
      end

      def cabinet?(ent)
        ent.is_a?(Sketchup::ComponentInstance) && !ent.definition.get_attribute(DICT, 'cab').nil?
      end

      # The cabinet the user means: a selected cabinet, or the one they are editing inside.
      def selected_cabinet
        model = Sketchup.active_model
        return nil unless model
        sel = model.selection.to_a
        hit = sel.find { |e| cabinet?(e) }
        return hit if hit
        path = model.active_path || []
        path.reverse.find { |e| cabinet?(e) }
      end

      def wall_by_pid(pid)
        m = Sketchup.active_model
        g = m.find_entity_by_persistent_id(pid.to_i) if pid && m.respond_to?(:find_entity_by_persistent_id)
        g = nil unless g && wall?(g)
        g || selected_wall
      end

      def selected_wall
        m = Sketchup.active_model
        m && m.selection.to_a.find { |e| wall?(e) }
      end

      # Toolbar tools: walls, move the selected unit.
      def start_tool(name)
        model = Sketchup.active_model
        case name
        when 'walls'
          model.select_tool(WallTool.new)
        when 'update'
          UI.start_timer(0.1, false) { guard('Update') { update_from_file } } # not from inside the panel's own callback
        when 'drawings'
          n = make_drawings
          UI.messagebox("TCE drawings: Plan, plus an Elevation and a Side scene for #{n} wall run#{n == 1 ? '' : 's'}.\n\nClick the scene tabs along the top of the drawing to switch views. Press Drawings again after changes. In LayOut, File > Send to LayOut and pick these scenes for approval drawings.") if n
        when 'walls_toggle'
          on = toggle_walls
          Sketchup.status_text = { some: 'Selected walls hidden. Walls on/off with nothing selected shows them all again.', true => 'Walls shown', false => 'Walls hidden (Walls on/off again to show them)' }[on].to_s
        when 'fill'
          fill_gap
        when 'worktops'
          l = make_worktops
          Sketchup.status_text = "TCE worktops: #{l.size} piece#{l.size == 1 ? '' : 's'} (#{l.map { |w| "#{w[:length]}x#{w[:depth]}" }.join(', ')}). Press Worktops again after moving units." if l
        when 'dims_toggle'
          on = toggle_dims
          Sketchup.status_text = on ? 'Dimensions shown' : 'Dimensions hidden' unless on.nil?
        when 'layout'
          out = send_to_layout
          Sketchup.status_text = "TCE: drawings sent to LayOut (#{File.basename(out)})" if out
        when 'dims'
          n = dimension_room
          Sketchup.status_text = "TCE dimensions: #{n} units dimensioned. Tags 'TCE plan dimensions' and 'TCE heights' switch them on/off." if n
        when 'move'
          inst = selected_cabinet
          if inst && inst.parent.is_a?(Sketchup::Model)
            model.select_tool(PlaceTool.new(inst.definition, inst))
          else
            UI.messagebox('Click a TCE unit first, then Move unit picks it up so it snaps to walls and units again.')
          end
        end
      end

      # Change boards: the panel works out each unit's parts with the new boards, then sends them back.
      def bulk_request(d)
        model = Sketchup.active_model
        list = if d['all']
                 model.active_entities.grep(Sketchup::ComponentInstance).select { |e| cabinet?(e) }
               else
                 model.selection.to_a.grep(Sketchup::ComponentInstance).select { |e| cabinet?(e) }
               end
        if list.empty?
          UI.messagebox(d['all'] ? 'There are no TCE units in this model yet.' : 'Select the units to change first (click, or Ctrl+click for several, or drag a box round them).')
          return
        end
        items = list.map do |e|
          { pid: e.persistent_id, name: e.definition.get_attribute(DICT, 'label') || e.definition.name, c: JSON.parse(e.definition.get_attribute(DICT, 'cab')) }
        end
        panel_js("TCEUI.bulk(#{JSON.generate(items)}, #{JSON.generate(d['changes'] || {})})")
      end

      # A cabinet definition that never got placed (Esc while placing).
      def tidy_unused(defn)
        model = Sketchup.active_model
        return unless defn.valid? && defn.count_instances.zero?
        model.start_operation('TCE: cancel place', true, false, true)
        model.definitions.remove(defn) if model.definitions.respond_to?(:remove)
        tidy_movers(model)
        model.commit_operation
      end

      def send_selection(force = false)
        return unless @dialog && @dialog.visible?
        inst = selected_cabinet
        wall = inst ? nil : selected_wall
        if wall
          js("TCEUI.selectWall(#{JSON.generate(wall_info(wall))})")
        elsif inst
          d = inst.definition
          info = { name: inst.name.to_s.empty? ? d.get_attribute(DICT, 'name') : inst.name,
                   c: JSON.parse(d.get_attribute(DICT, 'cab')), pid: inst.persistent_id }
          info[:force] = true if force
          js("TCEUI.select(#{JSON.generate(info)})")
        else
          count = Sketchup.active_model ? Sketchup.active_model.selection.size : 0
          js("TCEUI.select({count: #{count}})")
        end
      end

      # ------------------------------------------------------------- building
      def place(data)
        model = Sketchup.active_model
        side = data['side']
        anchor = side ? selected_cabinet : nil
        if side && !anchor
          UI.messagebox('Click a TCE unit first, then Add left / Add right puts the new one tight up against it.')
          return
        end
        model.start_operation('TCE: new cabinet', true)
        defn = model.definitions.add(data['name'].to_s.empty? ? 'TCE cabinet' : data['name'])
        fill_definition(defn, data)
        if anchor
          inst = (anchor.parent.respond_to?(:entities) ? anchor.parent.entities : model.active_entities)
                 .add_instance(defn, anchor.transformation * Geom::Transformation.translation(beside(anchor, data['c'], side)))
          model.commit_operation
          model.selection.clear
          model.selection.add(inst)
        else
          model.commit_operation
          # the cabinet follows the mouse: it turns onto the nearest wall and clicks to units and corners
          model.select_tool(PlaceTool.new(defn))
        end
      rescue StandardError
        model.abort_operation if model
        raise
      end

      # How far the new cabinet's origin sits from the anchor's, so the two butt up with nothing
      # overlapping (end panels and fillers count as part of each unit's width).
      def beside(anchor, newc, side)
        a = JSON.parse(anchor.definition.get_attribute(DICT, 'cab'))
        x = if side == 'right'
              a['W'].to_f + extra(a, 'right') + extra(newc, 'left')
            else
              -(extra(a, 'left') + newc['W'].to_f + extra(newc, 'right'))
            end
        Geom::Vector3d.new(mm(x), 0, 0)
      end

      def extra(c, side)
        on = ->(v) { v == side || v == 'both' }
        e = 0.0
        e += (c['t'] || 18).to_f if on.call(c['ep'])
        e += (c['fw'] || 100).to_f if on.call(c['fil'])
        e
      end

      def update(data)
        inst = nil
        if data['pid']
          m = Sketchup.active_model
          inst = m.find_entity_by_persistent_id(data['pid']) if m.respond_to?(:find_entity_by_persistent_id)
          inst = nil unless cabinet?(inst)
        end
        inst ||= selected_cabinet
        unless inst
          UI.messagebox('Select a TCE cabinet first (click it once).')
          return
        end
        c = data['c']
        if Array(data['boxes']).empty? || (c && %w[W H D].any? { |k| c.key?(k) && c[k].to_f <= 0 })
          Sketchup.status_text = 'TCE: not updated, the unit needs a width, height and depth.'
          return
        end
        model = Sketchup.active_model
        # Opened the unit to click a part (e.g. the kicker): step back out before redrawing it, or SketchUp
        # redraws the parts under the open edit and the unit jumps (Rob 21 Dec).
        5.times do
          break unless model.active_path && model.active_path.include?(inst)
          model.close_active
        end
        model.start_operation('TCE: update cabinet', true)
        inst.make_unique if inst.definition.count_instances > 1
        defn = inst.definition
        defn.entities.clear!
        fill_definition(defn, data)
        want = data['name'].to_s
        if !want.empty? && defn.get_attribute(DICT, 'label') != want
          defn.name = model.definitions.unique_name(want)
        end
        defn.set_attribute(DICT, 'label', want)
        defn.set_attribute(DICT, 'name', defn.name)
        tidy_movers(model)
        model.commit_operation
      rescue StandardError
        model.abort_operation if model
        raise
      end

      # Doors and drawers of the old version of an edited cabinet are left unused: remove only those.
      def tidy_movers(model)
        return unless model.definitions.respond_to?(:remove)
        old = model.definitions.select { |d| d.name =~ /\ATCE (door|drawer|flap)/ && d.count_instances.zero? }
        old.each { |d| model.definitions.remove(d) }
      rescue StandardError => e
        puts "TCE Cabinets: tidy skipped (#{e.message})"
      end

      def fill_definition(defn, data)
        defn.set_attribute(DICT, 'cab', JSON.generate(data['c']))
        defn.set_attribute(DICT, 'name', defn.name.to_s) # SketchUp makes it unique (Base unit#1) so cutlist labels don't clash
        defn.set_attribute(DICT, 'version', VERSION)
        defn.description = 'TCE cabinet — edit it in the TCE Cabinets panel'
        mats = {}
        (data['mats'] || {}).each { |name, m| mats[name] = material_for(name, m) }
        defn.set_attribute(DICT, 'label', data['name'].to_s) if defn.get_attribute(DICT, 'label').nil?
        movers = {}
        (data['boxes'] || []).each do |b|
          mv = b['mv']
          if mv.is_a?(Hash)
            key = mv['t'] == 'drawer' ? "drawer #{mv['id']}" : "front #{movers.size}"
            (movers[key] ||= { 'mv' => mv, 'boxes' => [] })['boxes'] << b
          else
            draw_box(defn.entities, b, mats[b['m']])
          end
        end
        movers.each_value { |m| draw_mover(defn.entities, m['mv'], m['boxes'], mats) }
      end

      # v0.4: each door, flap and drawer is its own little component that the Interact tool can
      # open (Dynamic Components onClick). Its origin is the hinge line / drawer corner.
      def draw_mover(ents, mv, boxes, mats)
        b0 = boxes.first
        x0 = boxes.map { |b| b['x'].to_f }.min
        y0 = boxes.map { |b| b['y'].to_f }.min
        z0 = boxes.map { |b| b['z'].to_f }.min
        x1 = boxes.map { |b| b['x'].to_f + b['dx'].to_f }.max
        z1 = boxes.map { |b| b['z'].to_f + b['dz'].to_f }.max
        px, py, pz = x0, y0, z0
        anim = nil
        case mv['t']
        when 'door'
          px = mv['hinge'] == 'right' ? x1 : x0
          anim = ['rotz', mv['hinge'] == 'right' ? 95 : -95]
        when 'flap'
          pz = z1
          anim = ['rotx', -100]
        when 'drawer'
          ylen = boxes.map { |b| b['y'].to_f + b['dy'].to_f }.max - y0
          anim = ['y', -[ylen * 0.8, 120].max]
        end
        model = Sketchup.active_model
        name = mv['t'] == 'drawer' ? 'TCE drawer' : (mv['t'] == 'flap' ? 'TCE flap' : 'TCE door')
        sub = model.definitions.add(name)
        boxes.each do |b|
          rb = b.merge('x' => b['x'].to_f - px, 'y' => b['y'].to_f - py, 'z' => b['z'].to_f - pz)
          draw_box(sub.entities, rb, mats[b['m']])
        end
        inst = ents.add_instance(sub, Geom::Transformation.translation([mm(px), mm(py), mm(pz)]))
        inst.name = b0['n'].to_s
        make_interactive(sub, inst, anim, py) if anim
        inst
      end

      def make_interactive(sub, inst, anim, py)
        d = 'dynamic_attributes'
        attr, target = anim
        if attr == 'y'
          y0 = mm(py).to_f # inches, the units we tell the DC we use
          formula = "ANIMATE(\"y\",#{y0.round(4)},#{(y0 + mm(target).to_f).round(4)})"
          start = y0
        else
          formula = "ANIMATE(\"#{attr}\",0,#{target})"
          start = 0
        end
        [sub, inst].each do |e|
          e.set_attribute(d, '_formatversion', 1.0)
          e.set_attribute(d, '_has_movetool_behaviors', 0.0)
          e.set_attribute(d, '_lengthunits', 'INCHES')
          e.set_attribute(d, 'onclick', formula)
          e.set_attribute(d, '_onclick_label', 'onClick')
          e.set_attribute(d, attr, start)
          e.set_attribute(d, "_#{attr}_label", attr.upcase)
        end
      rescue StandardError => e
        puts "TCE Cabinets: Interact not set on #{inst.name} (#{e.message})"
      end

      def mm(v)
        v.to_f.mm
      end

      # One part = one group, a solid box, named after the part, with its cutlist data attached.
      def draw_box(ents, b, mat)
        x = b['x'].to_f; y = b['y'].to_f; z = b['z'].to_f
        dx = b['dx'].to_f; dy = b['dy'].to_f; dz = b['dz'].to_f
        return if dx <= 0 || dy <= 0 || dz <= 0
        g = ents.add_group
        g.name = b['n'].to_s
        pts = [[x, y, z], [x + dx, y, z], [x + dx, y + dy, z], [x, y + dy, z]].map { |p| Geom::Point3d.new(*p.map { |v| mm(v) }) }
        face = g.entities.add_face(pts)
        face.pushpull(face.normal.z < 0 ? -mm(dz) : mm(dz))
        if mat
          g.material = mat
          orient_grain(g, mat, b) if mat.texture
        end
        { 'name' => b['n'], 'board' => b['m'], 'length' => b['l'], 'width' => b['w'], 'thickness' => b['th'],
          'edging' => b['e'], 'grain' => b['grain'], 'kind' => b['kind'] }.each { |k, v| g.set_attribute(PART_DICT, k, v.to_s) }
        g
      end

      # Point the texture's grain (runs up the swatch image) along the part's length.
      def orient_grain(g, mat, b)
        axis = { 'x' => Geom::Vector3d.new(1, 0, 0), 'y' => Geom::Vector3d.new(0, 1, 0), 'z' => Geom::Vector3d.new(0, 0, 1) }[b['grain']]
        return unless axis
        s = mm(TEX_MM)
        g.entities.grep(Sketchup::Face).each do |f|
          n = f.normal
          next if n.parallel?(axis) # end grain faces: leave as they are
          v = axis
          u = n.cross(v)
          next unless u.valid?
          o = f.vertices.first.position
          f.position_material(mat, [o, [0, 0, 0], o.offset(u, s), [1, 0, 0], o.offset(v, s), [0, 1, 0]], true)
        end
      rescue StandardError => e
        puts "TCE Cabinets: grain not set on #{b['n']} (#{e.message})"
      end

      def material_for(name, m)
        model = Sketchup.active_model
        mat = model.materials[name]
        return mat if mat
        mat = model.materials.add(name)
        hex = m['hex'].to_s.sub('#', '')
        hex = 'd9d6cf' unless hex =~ /\A\h{6}\z/
        mat.color = Sketchup::Color.new(hex[0, 2].to_i(16), hex[2, 2].to_i(16), hex[4, 2].to_i(16))
        code = m['code'].to_s
        tex = File.join(TEX_DIR, "#{code}.jpg")
        if !code.empty? && File.exist?(tex) && File.size(tex) > 4000 # tiny files are plain-colour placeholders
          mat.texture = tex
          mat.texture.size = [mm(TEX_MM), mm(TEX_MM)] if mat.texture
        end
        mat
      end

      # --------------------------------------------------------------- export
      def all_cabinets
        list = []
        Sketchup.active_model.definitions.each do |d|
          next if d.image? || d.get_attribute(DICT, 'cab').nil?
          insts = d.instances
          next if insts.empty?
          c = JSON.parse(d.get_attribute(DICT, 'cab'))
          base = d.get_attribute(DICT, 'name').to_s
          base = d.name if base.empty?
          insts.each_with_index do |inst, i|
            nm = inst.name.to_s.empty? ? (insts.size > 1 ? "#{base} (#{i + 1})" : base) : inst.name
            list << { name: nm, c: c }
          end
        end
        list.sort_by { |h| h[:name].to_s }
      end

      def export_request
        list = all_cabinets
        if list.empty?
          UI.messagebox('There are no TCE cabinets in this model yet.')
          return
        end
        title = Sketchup.active_model.title.to_s
        js("TCEUI.exportJob(#{JSON.generate(list)}, #{title.to_json})")
      end

      def save_export(data)
        model = Sketchup.active_model
        dir = model.path.to_s.empty? ? nil : File.dirname(model.path)
        base = model.title.to_s.empty? ? 'tce-cutlist' : "#{model.title} cutlist"
        path = UI.savepanel('Save the cutlist for the TCE optimiser', dir, "#{base}.csv")
        return unless path
        path += '.csv' unless path.downcase.end_with?('.csv')
        File.write(path, data['csv'], mode: 'w:UTF-8')
        jpath = path.sub(/\.csv\z/i, '') + ' (cabinet job).json'
        File.write(jpath, data['json'], mode: 'w:UTF-8')
        UI.messagebox("Cutlist saved: #{data['cabinets']} cabinets, #{data['parts']} parts.\n\n" \
                      "#{File.basename(path)}  -> optimiser, Import Spreadsheet\n" \
                      "#{File.basename(jpath)}  -> fixings and CNC")
      end
    end

    require File.join(DIR, 'walls')
    require File.join(DIR, 'place_tool')
    require File.join(DIR, 'dims')
    require File.join(DIR, 'drawings')
    require File.join(DIR, 'runs')
    require File.join(DIR, 'ease')
    require File.join(DIR, 'layout_send')

    # Right-click menu: added once per SketchUp session (also after Update/Reload, which skip the block below)
    unless TCE::Cabinets.instance_variable_get(:@ctx_menu)
      UI.add_context_menu_handler { |m| TCE::Cabinets.guard('Right-click menu') { TCE::Cabinets.context_menu(m) } }
      TCE::Cabinets.instance_variable_set(:@ctx_menu, true)
    end

    # ---------------------------------------------------------------- menus
    unless file_loaded?(__FILE__)
      cmd = UI::Command.new('TCE Cabinets') { TCE::Cabinets.show_panel }
      mac = Sketchup.platform == :platform_osx
      cmd.small_icon = File.join(DIR, 'icons', mac ? 'tce_16.png' : 'tce.svg')
      cmd.large_icon = File.join(DIR, 'icons', mac ? 'tce_24.png' : 'tce.svg')
      cmd.tooltip = 'TCE Cabinets'
      cmd.status_bar_text = 'Build cabinets the TCE way and export the cutlist'

      # One button per job, like the Cabinet Sense toolbar (Rob, 18 Dec)
      make = lambda do |title, icon_name, tip, &blk|
        c = UI::Command.new(title, &blk)
        ic = File.join(DIR, 'icons', "#{icon_name}.svg")
        ic = File.join(DIR, 'icons', 'tce_24.png') if mac || !File.exist?(ic)
        c.small_icon = ic
        c.large_icon = ic
        c.tooltip = title
        c.status_bar_text = tip
        c
      end
      units = [
        ['base', 'New base unit', 'Base unit with the panel\'s boards: it follows the mouse, click to drop it'],
        ['wall', 'New wall unit', 'Wall unit with the panel\'s boards: it follows the mouse, click to drop it'],
        ['tall', 'New tall unit', 'Tall larder with the panel\'s boards: it follows the mouse, click to drop it'],
        ['wardrobe', 'New wardrobe', 'Wardrobe with the panel\'s boards: it follows the mouse, click to drop it']
      ].map { |t, title, tip| make.call(title, t, tip) { TCE::Cabinets.panel_js("TCEUI.newUnit(#{t.to_json})") } }
      left = make.call('Add unit to the left', 'add_left', 'New unit tight up against the left of the selected one') { TCE::Cabinets.panel_js("TCEUI.addSide('left')") }
      right = make.call('Add unit to the right', 'add_right', 'New unit tight up against the right of the selected one') { TCE::Cabinets.panel_js("TCEUI.addSide('right')") }
      walls = make.call('Draw walls', 'walls', 'Click a corner, type each wall length (locked to the red/green axes), Enter. Ctrl flips the wall thickness side') { TCE::Cabinets.guard('Walls') { TCE::Cabinets.start_tool('walls') } }
      move = make.call('Move unit', 'move', 'Pick up the selected unit: it snaps to walls, units and corner gaps again') { TCE::Cabinets.guard('Move') { TCE::Cabinets.start_tool('move') } }
      dims = make.call('Dimension the room', 'dims', 'Plan dimensions for every wall run (wall, units, gaps, windows/doors) and heights up each wall. Click again after changes to redo them') { TCE::Cabinets.guard('Dimensions') { TCE::Cabinets.start_tool('dims') } }
      drw = make.call('Drawings (plan, elevations, sides)', 'drawings', 'Makes scenes: Plan, an Elevation for each wall with units, and Side views, all dimensioned and flat for LayOut') { TCE::Cabinets.guard('Drawings') { TCE::Cabinets.start_tool('drawings') } }
      fillc = make.call('Fill gap', 'fill', 'Click a unit on a wall: fills the space beside it with equal units, up to the next unit or the wall end') { TCE::Cabinets.guard('Fill') { TCE::Cabinets.panel_js("TCEUI.tool('fill')") } }
      wtop = make.call('Worktops', 'worktops', 'Draws worktops over every run of base units (thickness and overhang from Room settings). Press again after changes') { TCE::Cabinets.guard('Worktops') { TCE::Cabinets.start_tool('worktops') } }
      lay = make.call('Send drawings to LayOut', 'layout', 'Saves the model, then makes an A3 LayOut file next to it: a page for the plan, each elevation and side, with a TCE title block') { TCE::Cabinets.guard('LayOut') { TCE::Cabinets.start_tool('layout') } }
      dtog = make.call('Dimensions on/off', 'dims_toggle', 'Hide or show the dimensions') { TCE::Cabinets.guard('Dimensions on/off') { TCE::Cabinets.start_tool('dims_toggle') } }
      wtog = make.call('Walls on/off', 'walls_toggle', 'Hide or show all the walls and the floor') { TCE::Cabinets.guard('Walls on/off') { TCE::Cabinets.start_tool('walls_toggle') } }
      copyc = UI::Command.new('Copy unit settings') { TCE::Cabinets.guard('Copy') { TCE::Cabinets.copy_settings } }
      pastef = UI::Command.new('Paste boards & finish') { TCE::Cabinets.guard('Paste') { TCE::Cabinets.paste_settings(:finish) } }
      pastea = UI::Command.new('Paste all but size') { TCE::Cabinets.guard('Paste') { TCE::Cabinets.paste_settings(:all) } }
      swaph = UI::Command.new('Swap hinge side') { TCE::Cabinets.guard('Swap hinges') { TCE::Cabinets.swap_hinges } }
      [copyc, pastef, pastea, swaph].each { |c| c.status_bar_text = 'TCE Cabinets: works on the selected units (give it a shortcut in Window > Preferences > Shortcuts)' }
      exp = make.call('Export cutlist for the TCE optimiser', 'export', 'Cutlist CSV + cabinet job file for every TCE unit in the model') do
        TCE::Cabinets.show_panel
        UI.start_timer(1.0, false) { TCE::Cabinets.guard('Export') { TCE::Cabinets.export_request } }
      end

      menu = UI.menu('Extensions').add_submenu('TCE Cabinets')
      menu.add_item(cmd)
      menu.add_separator
      menu.add_item(walls)
      menu.add_item(wtog)
      units.each { |u| menu.add_item(u) }
      menu.add_item(move)
      menu.add_item(fillc)
      menu.add_item(wtop)
      menu.add_item(left)
      menu.add_item(right)
      menu.add_separator
      [copyc, pastef, pastea, swaph].each { |c| menu.add_item(c) }
      menu.add_separator
      menu.add_item('Update TCE Cabinets from .rbz file...') { TCE::Cabinets.guard('Update') { TCE::Cabinets.update_from_file } }
      menu.add_item('Reload TCE Cabinets (no restart)') { TCE::Cabinets.guard('Reload') { TCE::Cabinets.reload! } }
      menu.add_separator
      menu.add_item(drw)
      menu.add_item(lay)
      menu.add_item(dtog)
      menu.add_item(dims)
      menu.add_item(exp)

      tb = UI::Toolbar.new('TCE Cabinets')
      tb.add_item(cmd)
      tb.add_separator
      tb.add_item(walls)
      tb.add_item(wtog)
      tb.add_separator
      units.each { |u| tb.add_item(u) }
      tb.add_separator
      tb.add_item(move)
      tb.add_item(fillc)
      tb.add_item(wtop)
      tb.add_item(left)
      tb.add_item(right)
      tb.add_separator
      tb.add_item(drw)
      tb.add_item(lay)
      tb.add_item(dtog)
      tb.add_item(exp)
      tb.restore
      file_loaded(__FILE__)
    end
  end
end
