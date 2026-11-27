#include "runtime.hpp"
#include <iostream>
#include <stdexcept>
#include <fstream>
#include <sstream>

static void require(bool value, const char *message) {
  if (!value) throw std::runtime_error(message);
}

int main(int argc, char **argv) {
  try {
    if (argc == 3) {
      timeless::Runtime tracked;
      for (int i = 1; i < argc; ++i) {
        std::ifstream file(timeless::file_path(argv[i]), std::ios::binary);
        require(static_cast<bool>(file), "Read shared runtime bundle");
        std::ostringstream source; source << file.rdbuf();
        tracked.evaluate(source.str(), argv[i]);
      }
      int measurements = 0;
      int stable_measurements = 0;
      tracked.measure = [&](const timeless::Node &node, float width) {
        ++measurements;
        if (node.text == "No operation") ++stable_measurements;
        return YGSize{std::min(width, static_cast<float>(node.text.size()) * 10), 20};
      };
      tracked.evaluate(R"(
        var caption = Timeless.ref('aa'), clicks = 0, visible = Timeless.ref(false);
        Timeless.Native.render(Timeless.View({attributes:{n:'scene'},style:{alignItems:'flex-start'}}, [
          Timeless.Input({attributes:{n:'input'}, value:Timeless.ref('')}),
          Timeless.View({attributes:{n:'caption'}}, [caption]),
          Timeless.Button({attributes:{n:'noop'}, onClick(){}}, ['No operation']),
          Timeless.Button({attributes:{n:'change'}, onClick(){caption.as(++clicks === 1 ? 'bb' : 'long caption')}}, ['Change']),
          Timeless.Button({attributes:{n:'structure'}, onClick(){visible.as(!visible.value)}}, ['Structure']),
          Timeless.Show({when:visible,ok:()=>[Timeless.View({attributes:{n:'conditional'}},['Conditional'])]})
        ]));
      )");
      tracked.update(400, 300); tracked.pump(); tracked.update(400, 300);
      auto root = tracked.root();
      auto input = tracked.find("input");
      auto yoga = input->layout;
      auto passes = tracked.layout_passes, reads = tracked.parsed_nodes;
      auto passive_paint = tracked.find("noop")->paint_revision;
      auto before = measurements;
      tracked.event(tracked.find("noop")->id, "click");
      tracked.state(tracked.find("noop")->id, "hover", true);
      require(!tracked.update(400, 300), "Events without mutations must not refresh the scene");
      require(tracked.parsed_nodes == reads && measurements == before, "No-op events must not decode or measure");
      tracked.input(input->id, "Native text");
      require(tracked.update(400, 300), "Input values must reach the scene");
      require(input->text == "Native text" && tracked.layout_passes == passes, "Fixed inputs must not lay out the page");
      require(tracked.parsed_nodes == reads + 1, "Input updates decode only the changed field");
      require(tracked.find("noop")->paint_revision == passive_paint, "Field updates must not invalidate unrelated controls");
      tracked.event(tracked.find("change")->id, "click");
      tracked.update(400, 300);
      require(tracked.layout_passes == passes, "Equal text dimensions reuse Yoga layout");
      tracked.event(tracked.find("change")->id, "click");
      tracked.update(400, 300);
      require(tracked.layout_passes == passes + 1, "Changed text dimensions must lay out");
      require(tracked.root() == root && tracked.find("input") == input && input->layout == yoga,
              "Reactive updates preserve decoded nodes and Yoga identities");
      auto stable_before_structure = stable_measurements;
      tracked.event(tracked.find("structure")->id, "click");
      tracked.update(400, 300);
      require(tracked.find("conditional"), "Structural insertion must be decoded");
      require(tracked.root() == root && tracked.find("input") == input && input->layout == yoga,
              "Structural updates retain unaffected fields and Yoga nodes");
      require(stable_measurements == stable_before_structure, "Structural updates reuse measurements of unaffected text");
      tracked.event(tracked.find("structure")->id, "click"); tracked.update(400, 300);
      require(!tracked.find("conditional"), "Structural removal must release the node index");
      tracked.evaluate("setTimeout(() => {}, 0); Promise.resolve().then(() => {})");
      tracked.update(400, 300); reads = tracked.parsed_nodes;
      tracked.pump();
      require(!tracked.update(400, 300) && tracked.parsed_nodes == reads, "No-op timers and jobs must not invalidate the scene");
    }
    {
      timeless::Runtime scrolling;
      scrolling.load(R"(
        var metrics = null;
        var viewport = {type:'scroll-view', horizontal:'auto', vertical:'auto', style:{width:'160px',height:'100px'},
          attrs:{n:'scroll-metrics'}, _dispatchNativeEvent(type, value) { if(type === 'scroll') metrics = value; },
          children:[{type:'view',style:{width:'300px',height:'400px','flex-shrink':'0'},children:[]}]};
        __nativeBridge_render(viewport);
      )", "scroll-metrics.js");
      scrolling.update(160, 100);
      require(scrolling.scroll(scrolling.root()->id, 20, 40), "Scrollable content must move");
      scrolling.evaluate("if(metrics.scrollTop !== 40 || metrics.scrollLeft !== 20 || metrics.scrollHeight !== 400 || metrics.scrollWidth !== 300 || !(metrics.clientHeight > 0)) throw Error('Incomplete scroll metrics')");
    }
    timeless::Runtime runtime;
    int measurements = 0;
    runtime.measure = [&](const timeless::Node &, float) {
      ++measurements;
      return YGSize{40, 20};
    };
    runtime.load(R"(
      var text = {type:'text', value:'Stable', style:{}, attrs:{n:'text'}};
      var scene = {type:'view', style:{width:'100%',height:'100%','max-height':'none','max-width':'none'}, attrs:{n:'scene'}, children:[text]};
      __nativeBridge_render(scene);
    )", "embedded-app.js");
    require(runtime.update(320, 240), "Initial scene must render");
    auto scene = runtime.root();
    require(scene->width == 320 && scene->height == 240, "Unbounded maximum dimensions must not collapse the viewport");
    auto text = runtime.find("text");
    auto yoga = text->layout;
    require(!runtime.next_wake_delay(), "Settled scene must not schedule wakeups");
    int before = measurements;
    require(!runtime.update(320, 240), "Idle update must do no work");
    require(measurements == before, "Idle update must not measure text");
    require(runtime.update(320, 480), "Resize must update the layout");
    require(runtime.root() == scene && runtime.find("text") == text && text->layout == yoga,
            "Resize must retain the decoded scene and Yoga nodes");

    runtime.evaluate("var timer = setTimeout(() => {}, 60000)");
    runtime.update(320, 480);
    require(runtime.next_wake_delay().has_value(), "JS timers must wake a settled window");
    runtime.evaluate("clearTimeout(timer)");
    runtime.update(320, 480);
    require(!runtime.next_wake_delay(), "Canceled timers must let the window sleep");
    runtime.evaluate("var ticks = 0; setTimeout(() => ticks++, 0)");
    runtime.pump();
    runtime.update(320, 480);
    require(!runtime.next_wake_delay(), "One-shot timers must disarm after delivery");
    runtime.evaluate("if (ticks !== 1) throw Error('Timer must run once')");

    runtime.evaluate(R"(
      scene.style['-timeless-animation'] = JSON.stringify({name:'fade', duration:'86400s',
        timing:'linear', frames:[{offset:0, style:{opacity:'0', transform:'translateX(10px)'}},
                                {offset:1, style:{opacity:'1', transform:'translateX(20px)'}}]});
    )");
    runtime.update(320, 480);
    // Clear the start notification before measuring steady compositor frames.
    runtime.update(320, 480);
    scene = runtime.root();
    yoga = runtime.find("text")->layout;
    before = measurements;
    for (int frame = 0; frame < 100; ++frame)
      require(runtime.update(320, 480), "Running animation must request a frame");
    require(runtime.root() == scene && runtime.find("text")->layout == yoga,
            "Animation must reuse the scene and Yoga tree");
    require(measurements == before, "Animation must not measure text again");
    require(runtime.next_wake_delay() == std::chrono::milliseconds(16),
            "Only active animations need paced frame wakeups");
    runtime.reduce_motion = true;
    runtime.update(320, 480);
    require(runtime.root()->animation_opacity == 1 && runtime.root()->translate_x == 0,
            "Animation without fill must restore the base appearance");
    require(!runtime.next_wake_delay() && !runtime.update(320, 480),
            "Finished animation must return to sleep");

    runtime.evaluate("setTimeout(() => { throw Error('Old bundle timer'); }, 60000)");
    runtime.load("__nativeBridge_render(scene)", "replacement-app.js");
    runtime.update(320, 480);
    scene = runtime.root();
    require(!runtime.next_wake_delay(), "Loading in-memory JS must clear old timers");
    bool invalid_bundle = false;
    try {
      timeless::Runtime empty;
      empty.load("globalThis.started = true", "missing-root.js");
    } catch (const std::runtime_error &error) {
      invalid_bundle = std::string(error.what()).find("render()") != std::string::npos;
    }
    require(invalid_bundle, "In-memory bundles must call render()");

    runtime.evaluate("scene.children.push({type:'unimplemented'})");
    bool rejected = false;
    try { runtime.update(320, 480); } catch (const std::runtime_error &) { rejected = true; }
    require(rejected && runtime.root() == scene && runtime.find("text"),
            "Invalid snapshots must preserve the previous scene and node index");
    runtime.evaluate("scene.children.pop(); text.value = 'Changed'");
    runtime.update(320, 480);
    require(runtime.find("text")->text == "Changed", "Reactive updates must still replace the snapshot");
    std::cout << "Rendering reuse and on-demand wakeup tests passed\n";
    return 0;
  } catch (const std::exception &error) {
    std::cerr << error.what() << '\n';
    return 1;
  }
}
