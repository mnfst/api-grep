<?php

namespace App\Media;

use Google\Cloud\Storage\StorageClient;

class Gallery
{
    private StorageClient $storage;

    public function __construct()
    {
        $this->storage = new StorageClient(['projectId' => 'demo-project', 'keyFilePath' => 'key.json']);
    }

    public function publish(string $path)
    {
        $bucket = $this->storage->bucket('photo-bucket');
        return $bucket->upload(fopen($path, 'r'), ['name' => 'albums/cover.jpg']);
    }

    public function fetch(string $name)
    {
        $object = $this->storage->bucket('photo-bucket')->object($name);
        return $object->downloadAsString();
    }

    public function remove()
    {
        $this->storage->bucket('photo-bucket')->object('albums/old.jpg')->delete();
    }

    public function list()
    {
        return $this->storage->bucket('photo-bucket')->objects(['prefix' => 'albums/']);
    }

    public function archive(string $name)
    {
        $object = $this->storage->bucket('photo-bucket')->object($name);
        $object->copy('archive-bucket', ['name' => 'old/' . $name]);
        $object->update(['metadata' => ['archived' => 'yes']]);
        return $object->exists();
    }

    public function grant()
    {
        $this->storage->bucket('photo-bucket')->acl()->add('user-ana@example.com', 'READER');
        return $this->storage->bucket('photo-bucket')->iam()->policy();
    }

    public function buckets()
    {
        foreach ($this->storage->buckets() as $bucket) {
            echo $bucket->name();
        }
        $this->storage->createBucket('new-bucket', ['location' => 'EU']);
        $this->storage->bucket('photo-bucket')->signedUrl(new \DateTime('+1 hour'));
    }
}
