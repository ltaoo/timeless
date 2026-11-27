#pragma once
#include <chrono>
#include <filesystem>
#include <functional>
#include <memory>
#include <optional>
#include <quickjs.h>
#include <string>
#include <unordered_map>
#include <vector>
#include <yoga/Yoga.h>

namespace timeless {

class Value {
public:
  Value(JSContext *context, JSValue value) : context_(context), value_(value) {}
  Value(const Value &) = delete;
  Value &operator=(const Value &) = delete;
  Value(Value &&other) noexcept
      : context_(other.context_), value_(other.value_) {
    other.value_ = JS_UNDEFINED;
  }
  ~Value() { JS_FreeValue(context_, value_); }
  JSValue get() const { return value_; }

private:
  JSContext *context_;
  JSValue value_;
};

class Runtime;
struct NodeSnapshot {
  std::string type, name, text, placeholder;
  struct TextSpan {
    uint32_t start, end;
    std::unordered_map<std::string, std::string> style;
    std::string href;
    bool operator==(const TextSpan &) const = default;
  };
  std::vector<TextSpan> text_spans;
  std::unordered_map<std::string, std::string> style, attributes;
  bool disabled = false;
  bool open = true, modal = false;
  std::string kind, side, align, drawer_side, svg, src;
  int anchor = 0;
  bool virtual_anchor = false;
  float anchor_x = 0, anchor_y = 0, anchor_width = 0, anchor_height = 0;
  float offset = 8, cross_offset = 0;
  std::vector<float> grid_columns;
  int grid_count = 0;
  bool clickable = false;
  bool keyboard = false;
  bool checked = false, indeterminate = false, readonly = false;
  struct Option {
    std::string value, label;
    bool disabled;
    bool operator==(const Option &) const = default;
  };
  std::vector<Option> options;
  std::string horizontal = "auto", vertical = "auto";
  bool operator==(const NodeSnapshot &) const = default;
};

struct NodeGeometry {
  float scroll_x = 0, scroll_y = 0, content_width = 0, content_height = 0;
  float client_width = 0, client_height = 0;
  bool horizontal_bar = false, vertical_bar = false;
  float x = 0, y = 0, width = 0, height = 0;
  bool operator==(const NodeGeometry &) const = default;
};

struct Node : NodeSnapshot, NodeGeometry {
  Node(Runtime *owner, JSContext *context, JSValue object);
  ~Node();
  Runtime *owner;
  Value object;
  YGNodeRef layout;
  int id = 0;
  uint64_t paint_revision = 0;
  std::vector<std::unique_ptr<Node>> children;
  Node *parent = nullptr;
  bool animated = false;
  float animation_opacity = 1, translate_x = 0, translate_y = 0, scale_x = 1, scale_y = 1;
  struct Measurement { float width; YGMeasureMode width_mode, height_mode; YGSize size; };
  std::vector<Measurement> measurements;
  std::string property(const std::string &name,
                       const std::string &fallback = "") const;
  float number(const std::string &name, float fallback = 0) const;
  bool hidden() const;
  bool button() const;
  bool input() const;
  bool toggle() const;
  bool scrollable() const;
  bool contents() const;
  std::string content() const;
};

class Runtime {
public:
  Runtime();
  ~Runtime();
  Runtime(const Runtime &) = delete;
  Runtime &operator=(const Runtime &) = delete;
  void load(const std::string &filename);
  void load(const std::string &source, const std::string &filename);
  void evaluate(const std::string &source,
                const std::string &filename = "app.js");
  void pump();
  bool update(float width, float height);
  void request_update() { dirty_ = external_update_ = true; }
  std::optional<std::chrono::milliseconds> next_wake_delay() const;
  void state(int id, const std::string &name, bool value);
  bool event(int id, const std::string &name, const std::string &key = "", int modifiers = 0);
  bool pointer(int id, const std::string &name, float x, float y, int button = 0);
  void input(int id, const std::string &value);
  void link(int id, const std::string &url);
  void select(int id, const std::string &value);
  void toggle(int id);
  void dismiss(int id);
  void focus(int id);
  void receive_files(int id, const std::vector<std::string> &paths);
  bool scroll(int id, float x, float y);
  float scrollbar_size = 17;
  Node *find(int id) const;
  Node *find(const std::string &name) const;
  Node *root() const { return root_.get(); }
  JSContext *context() const { return context_; }
  std::function<YGSize(const Node &, float)> measure;
  size_t parsed_nodes = 0, layout_passes = 0;
  bool force_repaint = true;
  std::function<void(int, bool)> focus_control;
  std::function<void(int)> pick_files;
  bool reduce_motion = false;
  std::chrono::milliseconds turn_budget{5000};

private:
  using Clock = std::chrono::steady_clock;
  struct Timer {
    Value callback;
    Clock::time_point due;
    int interval;
  };
  JSRuntime *runtime_ = nullptr;
  JSContext *context_ = nullptr;
  JSValue root_object_ = JS_UNDEFINED;
  std::unique_ptr<Node> root_;
  std::unordered_map<int, Node *> nodes_;
  std::unordered_map<int, Timer> timers_;
  struct Animation {
    struct Frame { float offset; std::unordered_map<std::string, std::string> style; };
    std::string source, name, fill, timing;
    std::vector<Frame> frames;
    Clock::time_point start;
    float duration = 0, delay = 0;
    bool reverse = false, started = false, ended = false;
  };
  std::unordered_map<int, Animation> animations_;
  int next_node_ = 1, next_timer_ = 1;
  bool dirty_ = false;
  bool tracked_ = false;
  bool external_update_ = true;
  uint64_t paint_revision_ = 0;
  const std::unordered_map<int, Node *> *previous_nodes_ = nullptr;
  std::unordered_map<int, int> pending_updates_;
  float width_ = 0, height_ = 0;
  Clock::time_point deadline_;
  std::unique_ptr<Node> parse(JSValueConst object, Node *parent, int depth, bool shallow = false);
  std::unique_ptr<Node> retain(std::unique_ptr<Node> previous, std::unique_ptr<Node> next, Node *parent);
  bool call(JSValueConst object, const char *name, int argc,
            JSValueConst *argv);
  Value invoke(JSValueConst object, const char *name, int argc = 0,
               JSValueConst *argv = nullptr);
  void check(JSValueConst value);
  void jobs();
  void frames(Node &node, float x, float y);
  bool scroll_metrics(Node &node);
  void grid_widths(Node &node);
  void floating_frames(Node &node);
  void virtual_rows(JSValueConst object, bool visible);
  void animate();
  void scroll_event(Node &node, float x, float y);
  static JSValue render(JSContext *, JSValueConst, int, JSValueConst *);
  static JSValue invalidate(JSContext *, JSValueConst, int, JSValueConst *);
  static JSValue notify_update(JSContext *, JSValueConst, int, JSValueConst *);
  static JSValue log(JSContext *, JSValueConst, int, JSValueConst *);
  static JSValue schedule(JSContext *, JSValueConst, int, JSValueConst *, int);
  static JSValue cancel(JSContext *, JSValueConst, int, JSValueConst *);
  static int interrupt(JSRuntime *, void *);
  static JSValue host_method(JSContext *, JSValueConst, int, JSValueConst *, int, JSValue *);
};

std::string string(JSContext *context, JSValueConst value);
std::filesystem::path file_path(const std::string &value);
float pixels(const std::string &value, float fallback = 0);

} // namespace timeless
