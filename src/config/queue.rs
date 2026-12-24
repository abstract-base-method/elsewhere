use laravel::config::queue::{Queue, RedisQueue};
use laravel::config::{self, Env};
use laravel::time::ToSpan;

#[config::section]
fn queue(env: &Env) -> Queue {
    let mut queue = Queue::from_env(env);
    // Wake the worker as soon as an invalidation arrives on standalone Redis.
    queue.add_connection("redis", RedisQueue::from_env(env).block_for(2.seconds()));
    queue
}
