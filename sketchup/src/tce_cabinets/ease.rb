# TCE Cabinets — speed and ease: right-click menu on units and walls, copy a unit's settings and
# paste them onto others. Every action here is also a menu command, so it can have a keyboard
# shortcut (Window > Preferences > Shortcuts, filter "TCE").
module TCE
  module Cabinets
    # what "Paste boards & finish" carries; "Paste all but size" carries everything except SIZE_KEYS
    FINISH_KEYS = %w[kmat mat bmat fmat fstyle t bt ft range hdl pe gwd gfin hmk hpl dsys dsup rtype].freeze
    SIZE_KEYS = %w[type W H D name wz ep fil fw cbs hs dstk].freeze

    class << self
      def selected_cabinets
        m = Sketchup.active_model
        m ? m.selection.to_a.grep(Sketchup::ComponentInstance).select { |e| cabinet?(e) } : []
      end

      def cab_of(e)
        JSON.parse(e.definition.get_attribute(DICT, 'cab'))
      end

      def copy_settings
        inst = selected_cabinet
        unless inst
          UI.messagebox('Click the unit to copy from first.')
          return
        end
        @clip = cab_of(inst)
        @clip_name = inst.definition.get_attribute(DICT, 'label') || inst.definition.name
        Sketchup.status_text = "TCE: copied #{@clip_name}. Select other units and Paste boards & finish (or Paste all but size)."
        @clip_name
      end

      def clip?
        !@clip.nil?
      end

      # what: :finish or :all
      def paste_settings(what)
        unless @clip
          UI.messagebox('Copy a unit first (right-click it > TCE Cabinets > Copy unit settings).')
          return
        end
        ch = what == :finish ? @clip.select { |k, _| FINISH_KEYS.include?(k) } : @clip.reject { |k, _| SIZE_KEYS.include?(k) }
        bulk_request('changes' => ch, 'all' => false)
      end

      # Hinge side swapped on each selected unit (left <-> right).
      def swap_hinges
        list = selected_cabinets
        return UI.messagebox('Select the units first.') if list.empty?
        items = list.map do |e|
          c = cab_of(e)
          c['hs'] = c['hs'] == 'right' ? 'left' : 'right'
          { pid: e.persistent_id, name: e.definition.get_attribute(DICT, 'label') || e.definition.name, c: c }
        end
        panel_js("TCEUI.bulk(#{JSON.generate(items)}, {})")
        items.size
      end

      def hide_selected_walls
        sel = Sketchup.active_model.selection.to_a.select { |e| wall?(e) }
        toggle_walls unless sel.empty?
      end

      def show_all_walls
        tag_walls
        tce_tags.each { |l| l.visible = true if l.name.start_with?('TCE wall ') || l.name == 'TCE floor' }
      end

      # Right-click menu (built fresh each time from what is selected).
      def context_menu(menu)
        model = Sketchup.active_model
        return unless model
        cabs = selected_cabinets
        wl = model.selection.to_a.select { |e| wall?(e) }
        return if cabs.empty? && wl.empty? && !clip?
        sub = menu.add_submenu('TCE Cabinets')
        act = ->(title, &blk) { sub.add_item(title) { guard(title) { blk.call } } }
        unless cabs.empty?
          act.call('Edit in TCE panel') { show_panel }
          act.call('Move unit (snaps to walls)') { start_tool('move') } if cabs.size == 1
          if cabs.size == 1
            act.call('Add unit to the left') { panel_js("TCEUI.addSide('left')") }
            act.call('Add unit to the right') { panel_js("TCEUI.addSide('right')") }
            act.call('Fill gap beside this unit') { panel_js("TCEUI.tool('fill')") }
          end
          sub.add_separator
          act.call('Copy unit settings') { copy_settings } if cabs.size == 1
          if clip?
            act.call("Paste boards & finish from #{@clip_name}") { paste_settings(:finish) }
            act.call("Paste all but size from #{@clip_name}") { paste_settings(:all) }
          end
          act.call(cabs.size == 1 ? 'Swap hinge side' : "Swap hinge side (#{cabs.size} units)") { swap_hinges }
          act.call("Change boards on #{cabs.size == 1 ? 'this unit' : "these #{cabs.size} units"}...") { show_panel; panel_js("document.getElementById('bulkBox').open=true;document.getElementById('bulkBox').scrollIntoView()") }
        end
        unless wl.empty?
          sub.add_separator unless cabs.empty?
          act.call('Windows, doors, pipe boxes...') { show_panel }
          act.call(wl.size == 1 ? 'Hide this wall' : "Hide these #{wl.size} walls") { hide_selected_walls }
          act.call('Swap room side (thickness, skirting, coving)') { flip_walls(wl) }
          sk = wl.all? { |g| g.get_attribute(WALL, 'skirt') != 'off' }
          cv = wl.all? { |g| g.get_attribute(WALL, 'cove') != 'off' }
          act.call(sk ? 'Skirting off on this wall' : 'Skirting on') { wl.each { |g| set_wall_trim(g, 'skirt', !sk) } }
          act.call(cv ? 'Coving off on this wall' : 'Coving on') { wl.each { |g| set_wall_trim(g, 'cove', !cv) } }
        end
        act.call('Show all walls') { show_all_walls } if walls.any?
      end
    end
  end
end
